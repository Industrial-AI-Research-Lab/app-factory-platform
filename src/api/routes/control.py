"""Control routes (cancel, stop, revert, resume)"""

from llm.selected_model_routes import SelectedModelRoute

import asyncio
import logging
import inspect
import uuid
from storage.project_slots import TenantProjectLimitError

from fastapi import APIRouter, Depends, HTTPException, Request
from api.auth.middleware import require_auth
from pydantic import BaseModel
from typing import List, Optional

from api.deps import get_orchestrator, get_event_emitter
from api.auth.tenant_context import TenantContext, get_tenant_context
from api.auth.tenant_guard import load_authorized_project
from llm.connection_profile import bind_project_bifrost_key, reset_connection_routing_context, set_connection_routing_context
from llm.connection_resolver import ConnectionResolutionError, resolve_connection_profile
from orchestration.workflow_task_lifecycle import ResumeBlockedLookupError
from storage.checkpoint_restore_store import RestoreError
from storage.terminal_transition import TerminalTransitionConflict
from storage.project_finish import TERMINAL_PROJECT_STATUSES
from telemetry.tracer import create_task_with_context

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/projects", tags=["control"], dependencies=[Depends(require_auth)])


def _refuse_finished_unloaded_project(orchestrator, project_id: str, db_project: dict) -> None:
    # Only an unloaded project is judged by its stored status: a loaded one may be a
    # resume whose run has not written its new status yet.
    status = db_project.get("status")
    if project_id not in orchestrator.active_projects and status in TERMINAL_PROJECT_STATUSES:
        raise HTTPException(status_code=409, detail=f"Project already {status}")


def _raise_if_revert_refused(res) -> None:
    """A revert delegate returns {"status":"failed"} when it refuses BEFORE
    mutating (unsafe/unrepairable snapshot, no active run, missing snapshot).
    Surface that as 409 — otherwise the dict serializes as HTTP 200 and the
    client reads resp.ok as success, showing "Reverted" and re-sending onto a
    run that was never reverted."""
    if isinstance(res, dict) and res.get("status") == "failed":
        raise HTTPException(status_code=409, detail=res.get("error") or "Revert refused")


async def _assert_resume_allowed(
    orchestrator, project_id: str, *, require_stopped: bool = False
) -> None:
    """Fail-closed before any explicit workflow spawn from control routes."""
    if require_stopped:
        old_task = orchestrator.project_tasks.get(project_id)
        if old_task is not None and not old_task.done():
            raise HTTPException(
                status_code=409,
                detail="Wait until the active workflow stops before changing Runs",
            )
        try:
            for lookup_name in ("get_active_a2a_task_state", "get_open_a2a_task_state"):
                lookup = getattr(orchestrator.storage, lookup_name, None)
                if inspect.iscoroutinefunction(lookup) and await lookup(project_id):
                    raise HTTPException(
                        status_code=409,
                        detail="Previous remote task is still active or stopping",
                    )
            check_cancellation = getattr(orchestrator, "has_pending_a2a_cancellation", None)
            if inspect.iscoroutinefunction(check_cancellation) and await check_cancellation(
                project_id
            ):
                raise HTTPException(
                    status_code=409,
                    detail="Previous remote task cancellation is still pending",
                )
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(
                status_code=503, detail="Cannot verify remote task completion"
            ) from exc
    if orchestrator.projects.workflow_finalize_pending(project_id):
        raise HTTPException(
            status_code=409,
            detail="Workflow finalize in progress",
        )
    try:
        blocked = await orchestrator.get_resume_blocked_reason(project_id)
    except ResumeBlockedLookupError as exc:
        raise HTTPException(
            status_code=503,
            detail="Cannot verify resume safety",
        ) from exc
    if blocked:
        raise HTTPException(
            status_code=409,
            detail=f"Resume blocked: {blocked}",
        )


async def _spawn_resume_workflow(orchestrator, project_id: str, *, log_tag: str) -> str:
    """Spawn workflow under project lock; idempotent if a live task already exists."""
    existing = orchestrator.project_tasks.get(project_id)
    if existing is not None and not existing.done():
        logger.info(
            "[CONTROL] project_id=%s %s skipped — workflow already running",
            project_id,
            log_tag,
        )
        return "already_running"

    from storage.checkpoint_restore_store import CheckpointRestoreStore
    operations = CheckpointRestoreStore(orchestrator.storage)
    operation = await operations.get(project_id)
    active = await orchestrator.storage.get_active_run(project_id)
    restored_active = bool(active and active.get("restored_from"))
    if operation and operation.get("state") == "dispatched":
        if active and active.get("run_id") != operation["run_id"]:
            operation = None
    if restored_active or (operation and operation.get("state") != "failed"):
        # The coordinator owns this same lock. Call it before acquiring the
        # ordinary spawn lock and never fall back to a fresh scientific send.
        spawned = await orchestrator.ensure_workflow_running(project_id)
        return "resumed" if spawned else "not_resumed"
    async with orchestrator.projects.get_lock(project_id):
        return await _spawn_resume_workflow_locked(orchestrator, project_id, log_tag=log_tag)


async def _spawn_resume_workflow_locked(
    orchestrator,
    project_id: str,
    *,
    log_tag: str,
    explicit_bifrost_key: str | None = None
) -> str:
    """Ordinary task registration; caller holds the project lock."""
    from storage.checkpoint_restore_store import CheckpointRestoreStore

    operations = CheckpointRestoreStore(orchestrator.storage)
    existing = orchestrator.project_tasks.get(project_id)
    if existing is not None and not existing.done():
        logger.info(
            "[CONTROL] project_id=%s %s skipped — workflow already running",
            project_id,
            log_tag,
        )
        return "already_running"

    # A restore may have claimed the project after the first lookup.
    # Refuse this ordinary spawn; the caller can recover on its next call.
    try:
        await operations.assert_mutation_allowed(project_id)
    except Exception as exc:
        raise HTTPException(409, "Checkpoint restore prevents fresh resume") from exc
    await _assert_resume_allowed(orchestrator, project_id)

    async def run_workflow_with_error_handling():
        try:
            await orchestrator.run_workflow(project_id)
        except Exception:
            import traceback

            logger.error(
                "[CONTROL] project_id=%s workflow error (%s):\n%s",
                project_id,
                log_tag,
                traceback.format_exc(),
            )
            raise

    project = orchestrator.active_projects.get(project_id) or {}
    explicit_bifrost_key = bind_project_bifrost_key(project, explicit_bifrost_key)
    tenant_id = project.get("tenant_id")
    if not tenant_id:
        context = project.get("shared_context")
        tenant_id = getattr(context, "_tenant_id", None) if context else None
    if tenant_id:
        identity = project.get("llm_connection_identity") or {}
        try:
            await resolve_connection_profile(
                orchestrator.storage,
                tenant_id,
                model_id=(
                    SelectedModelRoute(identity["native_model_id"])
                    if identity.get("slug") == "system"
                    and identity.get("native_model_id")
                    else project.get("model_id")
                ),
                explicit_bifrost_key=explicit_bifrost_key,
                pinned_connection_slug=identity.get("slug"),
            )
        except ConnectionResolutionError as exc:
            raise HTTPException(status_code=409, detail={"code": exc.code, "message": exc.message}) from exc
    routing_token = set_connection_routing_context(
        orchestrator.storage,
        tenant_id,
        explicit_bifrost_key,
        pinned_connection_slug=(project.get("llm_connection_identity") or {}).get("slug"),
        pinned_model_id=(project.get("llm_connection_identity") or {}).get("model_id"),
        pinned_native_model_id=(project.get("llm_connection_identity") or {}).get("native_model_id"),
    ) if tenant_id else None
    try:
        t = create_task_with_context(run_workflow_with_error_handling())
    finally:
        if routing_token is not None:
            reset_connection_routing_context(routing_token)
    try:
        orchestrator.register_workflow_task(project_id, t)
    except Exception as exc:
        logger.warning(
            "[CONTROL] project_id=%s %s register_workflow_task failed: %s",
            project_id,
            log_tag,
            exc,
        )
        t.cancel()
        raise HTTPException(
            status_code=500,
            detail="Failed to register workflow task",
        ) from exc
    return "started"


async def _persist_resume_running_state(
    storage,
    project_id: str,
    project: dict,
    run_id: Optional[str],
    db_metadata: Optional[dict] = None,
) -> None:
    """Persist running status before reinstate/workflow — DB must lead in-memory."""
    metadata = project.get("metadata") or db_metadata or {}
    await storage.save_project(project_id, {
        "user_prompt": project.get("user_prompt", ""),
        "title": project.get("title", "Untitled Project"),
        "status": "running",
        "current_phase": project.get("current_phase") or "requirements",
        "approval_mode": project.get("approval_mode", "human"),
        "tenant_id": project.get("tenant_id"),
        "created_at": project.get("created_at"),
        "metadata": metadata,
    })
    if run_id:
        await storage.update_run_status(run_id, "running")


class CancelRequest(BaseModel):
    reason: Optional[str] = None
    resume: Optional[bool] = False


class StopRequest(BaseModel):
    reason: Optional[str] = None
    revert_to: Optional[dict] = None
    resume: Optional[bool] = False


class RevertRequest(BaseModel):
    target: dict
    resume: Optional[bool] = False


class RevertPreviewRequest(BaseModel):
    policy: dict


class ResumeRequest(BaseModel):
    prompt: Optional[str] = None


@router.post("/{project_id}/cancel")
async def cancel_project(
    project_id: str,
    body: CancelRequest,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
):
    """Cancel a running project."""
    orchestrator = get_orchestrator()
    if not orchestrator:
        raise HTTPException(status_code=500, detail="Orchestrator not initialized")
    _, db_project = await load_authorized_project(project_id, tenant_ctx)
    _refuse_finished_unloaded_project(orchestrator, project_id, db_project)
    try:
        await orchestrator.cancel_project(project_id, reason=body.reason or "Cancelled by user")
    except TerminalTransitionConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"status": "cancelled"}


@router.post("/{project_id}/stop")
async def stop_project(
    project_id: str,
    body: StopRequest,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
):
    """Stop project with optional revert."""
    orchestrator = get_orchestrator()
    if not orchestrator:
        raise HTTPException(status_code=500, detail="Orchestrator not initialized")
    _, db_project = await load_authorized_project(project_id, tenant_ctx)

    if body.revert_to:
        if project_id not in orchestrator.active_projects:
            raise HTTPException(status_code=404, detail="Project not found")
        # Revert checks the restore guard before cancelling under the project lock.
        try:
            res = await orchestrator.revert_project(project_id, body.revert_to, resume=bool(body.resume))
        except RestoreError as exc:
            raise HTTPException(
                status_code=exc.status_code,
                detail={"code": exc.code, "run_id": exc.run_id},
            ) from exc
        except TerminalTransitionConflict as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
        _raise_if_revert_refused(res)
        return {"status": "stopped", "revert": res}

    _refuse_finished_unloaded_project(orchestrator, project_id, db_project)
    try:
        await orchestrator.cancel_project(project_id, reason=body.reason or "Stopped by user")
    except TerminalTransitionConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    try:
        settled = await orchestrator.projects.wait_for_task_completion(project_id)
        if not settled:
            logger.warning(
                "[CONTROL] project_id=%s stop: workflow task did not settle within timeout",
                project_id,
            )
    except asyncio.CancelledError:
        logger.info(
            "[CONTROL] project_id=%s stop: workflow task cancelled during wait",
            project_id,
        )
    except Exception as exc:
        logger.warning(
            "[CONTROL] project_id=%s stop: error waiting for workflow task: %s",
            project_id,
            exc,
        )

    return {"status": "stopped"}


@router.post("/{project_id}/revert")
async def revert_project(
    project_id: str,
    body: RevertRequest,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
):
    """Revert project to a snapshot target."""
    orchestrator = get_orchestrator()
    if not orchestrator:
        raise HTTPException(status_code=500, detail="Orchestrator not initialized")
    await load_authorized_project(project_id, tenant_ctx)
    
    proj = orchestrator.active_projects.get(project_id)
    if not proj:
        # Try to load project on-demand (lazy loading)
        proj = await orchestrator.projects.load_project_to_active(
            project_id, orchestrator.agent_pool
        )
        if not proj:
            raise HTTPException(status_code=404, detail="Project not found")
    
    try:
        target_type = (body.target or {}).get("type") if isinstance(body.target, dict) else None

        if target_type == "message_sequence":
            # PRIMARY: Message-based revert using unified message system
            sequence = (body.target or {}).get("sequence")
            if sequence is None:
                raise HTTPException(status_code=400, detail="sequence is required for type='message_sequence'")
            res = await orchestrator.revert_to_message_sequence(project_id, int(sequence))
        elif target_type == "user_message":
            # Legacy facade removed in task-13. Reject explicitly instead of
            # silently falling through to revert_project's baseline-reset
            # fallback, which would destructively reset to project_started
            # instead of the requested user-message checkpoint.
            raise HTTPException(
                status_code=400,
                detail=(
                    "target.type='user_message' is removed. "
                    "Use type='message_sequence' with the message sequence number, "
                    "or POST /projects/{id}/stop-and-revert-latest for the previous user action."
                ),
            )
        else:
            res = await orchestrator.revert_project(project_id, body.target, resume=bool(body.resume))
        _raise_if_revert_refused(res)
        return res
    except HTTPException:
        raise
    except TenantProjectLimitError as exc:
        raise HTTPException(status_code=409, detail=exc.to_detail()) from exc
    except RestoreError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "run_id": exc.run_id},
        ) from exc
    except TerminalTransitionConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/{project_id}/revert/preview")
async def revert_preview(
    project_id: str,
    body: RevertPreviewRequest,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
):
    """Preview what a revert would do."""
    orchestrator = get_orchestrator()
    if not orchestrator:
        raise HTTPException(status_code=500, detail="Orchestrator not initialized")
    await load_authorized_project(project_id, tenant_ctx)
    
    proj = orchestrator.active_projects.get(project_id)
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    
    try:
        policy = body.policy or {"type": "tags", "all": ["user_action"]}
        snap = None
        if policy.get("type") == "tags":
            tags = policy.get("all") or ["user_action"]
            # The UI previews Stop + Revert with this policy, and that revert skips
            # points whose message an earlier revert deleted.
            if set(tags) == {"user_action"}:
                snap = await orchestrator.reverts.latest_user_point(project_id)
            else:
                snap = await orchestrator.reverts.resolve_latest_by_tags(project_id, tags)
        if not snap:
            snap = await orchestrator.reverts.resolve_latest_by_tags(project_id, ["system_checkpoint"])
        if not snap:
            return {"resolved": None, "message_for_user": "No revert points found. Will reset to baseline on revert."}
        
        meta = snap.get("meta") or {}
        message = f"Will revert to: {snap.get('label')}"
        prefill = meta.get("input_prefill")
        return {"resolved": snap, "prefill_input": prefill, "message_for_user": message}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/{project_id}/stop-and-revert-latest")
async def stop_and_revert_latest(
    project_id: str,
    body: CancelRequest,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
):
    """Stop the current workflow and revert to the latest user_message checkpoint."""
    orchestrator = get_orchestrator()
    event_emitter = get_event_emitter()
    
    if not orchestrator:
        raise HTTPException(status_code=500, detail="Orchestrator not initialized")
    await load_authorized_project(project_id, tenant_ctx)
    
    proj = orchestrator.active_projects.get(project_id)
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    
    try:
        res = await orchestrator.revert_to_latest_user_message(project_id)
        _raise_if_revert_refused(res)

        if body.resume:
            await _assert_resume_allowed(orchestrator, project_id)
            await _spawn_resume_workflow(
                orchestrator, project_id, log_tag="revert+resume"
            )
        return res
    except HTTPException:
        raise
    except TenantProjectLimitError as exc:
        raise HTTPException(status_code=409, detail=exc.to_detail()) from exc
    except RestoreError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "run_id": exc.run_id},
        ) from exc
    except TerminalTransitionConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/{project_id}/snapshots")
async def list_snapshots(
    project_id: str,
    limit: int = 100,
    tags: Optional[str] = None,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
):
    """List snapshots for a project."""
    orchestrator = get_orchestrator()
    if not orchestrator:
        raise HTTPException(status_code=500, detail="Orchestrator not initialized")
    await load_authorized_project(project_id, tenant_ctx)
    
    try:
        items = await orchestrator.list_snapshots(project_id, limit)
        if tags:
            want = set([t.strip() for t in tags.split(",") if t.strip()])
            filtered = []
            for s in items:
                s_tags = set(((s.get("meta") or {}).get("tags") or []))
                if want.issubset(s_tags):
                    filtered.append(s)
            items = filtered
        return {"snapshots": items}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/{project_id}/resume")
async def resume_project(
    project_id: str,
    body: ResumeRequest,
    request: Request,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
):
    """Resume a project by starting workflow execution from current state."""
    orchestrator = get_orchestrator()
    if not orchestrator:
        raise HTTPException(status_code=500, detail="Orchestrator not initialized")
    from api.routes.checkpoint_guards import checkpoint_resume_required

    # Classify and perform ordinary resume mutations within one lock scope, so
    # restore cannot claim the project between eligibility and those writes.
    async with orchestrator.projects.get_lock(project_id):
        storage, db_project = await load_authorized_project(project_id, tenant_ctx)
        recover_terminal = getattr(storage, "recover_terminal_attempt", None)
        if inspect.iscoroutinefunction(recover_terminal):
            try:
                if await recover_terminal(project_id):
                    storage, db_project = await load_authorized_project(
                        project_id, tenant_ctx
                    )
            except TerminalTransitionConflict as exc:
                raise HTTPException(status_code=409, detail=str(exc)) from exc
            except Exception as exc:
                raise HTTPException(
                    status_code=503, detail="Pending terminal state could not be recovered"
                ) from exc
        checkpoint_resume = await checkpoint_resume_required(storage, project_id, db_project)
        if not checkpoint_resume:
            return await _resume_project_locked(
                project_id, body, request, tenant_ctx,
                orchestrator=orchestrator, storage=storage, db_project=db_project,
            )

    # Recovery takes the same non-reentrant lock and rechecks durable state.
    # No status/prompt/runtime/event mutations occur in the HTTP path above.
    tenant_id = (db_project or {}).get("tenant_id") or tenant_ctx.tenant_id
    identity = (db_project or {}).get("llm_connection_identity") or {}
    try:
        await resolve_connection_profile(
            storage,
            tenant_id,
            model_id=(
                SelectedModelRoute(identity["native_model_id"])
                if identity.get("slug") == "system" and identity.get("native_model_id")
                else (db_project or {}).get("model_id")
            ),
            explicit_bifrost_key=request.headers.get("x-bf-vk"),
            pinned_connection_slug=identity.get("slug"),
        )
    except ConnectionResolutionError as exc:
        raise HTTPException(status_code=409, detail={"code": exc.code, "message": exc.message}) from exc
    routing_token = set_connection_routing_context(
        storage,
        tenant_id,
        request.headers.get("x-bf-vk"),
        pinned_connection_slug=identity.get("slug"),
        pinned_model_id=identity.get("model_id"),
        pinned_native_model_id=identity.get("native_model_id"),
    )
    try:
        resumed = await orchestrator.ensure_workflow_running(project_id)
    except TenantProjectLimitError as exc:
        raise HTTPException(status_code=409, detail=exc.to_detail()) from exc
    finally:
        reset_connection_routing_context(routing_token)
    return {"status": "resumed" if resumed else "not_resumed"}


async def _resume_project_locked(
    project_id,
    body,
    request,
    tenant_ctx,
    *,
    orchestrator,
    storage,
    db_project,
):
    """The ordinary resume path, called while holding the project lock."""
    if (db_project or {}).get("status") == "failed":
        raise HTTPException(status_code=409, detail="Failed project cannot be resumed")
    event_emitter = get_event_emitter()

    project = orchestrator.active_projects.get(project_id)
    if not project:
        if not db_project:
            raise HTTPException(status_code=404, detail="Project not found")
        try:
            project = await orchestrator.projects.load_project_to_active(
                project_id, orchestrator.agent_pool
            )
        except Exception as re:
            raise HTTPException(status_code=500, detail=f"Failed to reconstruct project context: {re}")
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")

    proj_tenant = (db_project or {}).get("tenant_id")
    tenant_id = proj_tenant or tenant_ctx.tenant_id
    if not tenant_id:
        raise HTTPException(status_code=401, detail="Tenant context is required")
    override_key = bind_project_bifrost_key(
        project, request.headers.get("x-bf-vk")
    )
    try:
        identity = project.get("llm_connection_identity") or {}
        profile, _, _ = await resolve_connection_profile(
            storage,
            tenant_id,
            model_id=(
                SelectedModelRoute(identity["native_model_id"])
                if identity.get("slug") == "system" and identity.get("native_model_id")
                else project.get("model_id")
            ),
            explicit_bifrost_key=override_key,
            pinned_connection_slug=identity.get("slug"),
        )
    except ConnectionResolutionError as exc:
        raise HTTPException(status_code=409, detail={"code": exc.code, "message": exc.message}) from exc

    sc = project.get("shared_context")
    was_terminal = (
        orchestrator._is_cancelled(project_id)
        or (db_project or {}).get("status") in ("cancelled", "failed", "completed")
    )
    await _assert_resume_allowed(
        orchestrator, project_id, require_stopped=was_terminal
    )
    if sc is not None:
        sc._ephemeral_fallback_models = (
            list(profile.fallback_models) if profile.fallback_models is not None else None
        )
        if was_terminal:
            run_id = project.get("run_id")
            try:
                if storage:
                    begin_attempt = getattr(storage, "begin_terminal_attempt", None)
                    if run_id and inspect.iscoroutinefunction(begin_attempt):
                        run = await storage.get_run(run_id)
                        if not run:
                            raise TerminalTransitionConflict("Active run is missing")
                        intent = run.get("terminal_intent")
                        if intent:
                            await storage.finish_terminal_attempt(
                                project_id,
                                run_id,
                                intent["attempt_id"],
                                intent["status"],
                                phase=intent["phase"],
                                reason=intent.get("reason"),
                                event_payload=(intent.get("event") or {}).get("data"),
                            )
                            run = await storage.get_run(run_id)
                            if not run or run.get("run_status") not in (
                                "completed", "failed", "cancelled"
                            ):
                                raise TerminalTransitionConflict(
                                    "Pending terminal state was not recovered"
                                )
                        attempt_id = run.get("terminal_attempt_id")
                        if not attempt_id:
                            attempt_id = await storage.ensure_terminal_attempt(
                                project_id, run_id
                            )
                        if run.get("run_status") in ("completed", "failed", "cancelled"):
                            await begin_attempt(
                                project_id, run_id, attempt_id, str(uuid.uuid4())
                            )
                        elif (db_project or {}).get("terminal_attempt_id") not in (
                            None, attempt_id
                        ):
                            await begin_attempt(
                                project_id,
                                run_id,
                                db_project["terminal_attempt_id"],
                                attempt_id,
                            )
                    else:
                        await _persist_resume_running_state(
                            storage,
                            project_id,
                            project,
                            run_id,
                            db_metadata=(db_project or {}).get("metadata"),
                        )
            except TenantProjectLimitError as exc:
                raise HTTPException(status_code=409, detail=exc.to_detail()) from exc
            except TerminalTransitionConflict as exc:
                logger.warning("[RESUME] project_id=%s attempt conflict: %s", project_id, exc)
                raise HTTPException(status_code=409, detail=str(exc)) from exc
            except Exception as e:
                logger.error(
                    "[RESUME] project_id=%s persist running failed: %s",
                    project_id,
                    e,
                )
                raise HTTPException(
                    status_code=503,
                    detail="Failed to persist resume state",
                ) from e
            orchestrator._reinstate_runtime(project_id, sc)
            project["status"] = "running"
        else:
            try:
                setattr(sc, "_cancelled", False)
            except Exception:
                pass
        if override_key:
            try:
                setattr(sc, "_ephemeral_api_key", override_key)
            except Exception:
                pass

    if body and isinstance(body, ResumeRequest) and body.prompt:
        new_prompt = (body.prompt or "").strip()
        if new_prompt:
            old_prompt = (project.get("user_prompt") or "").strip()
            prompt_changed = new_prompt != old_prompt
            # Clearing approvals while a gate waiter is still alive leaves the
            # running task polling a cancelled id until timeout. Refuse the
            # prompt change until the workflow is stopped.
            if prompt_changed:
                live = orchestrator.project_tasks.get(project_id)
                if live is not None and not live.done():
                    raise HTTPException(
                        status_code=409,
                        detail="Stop the running workflow before changing the prompt on resume",
                    )
                # Invalidate before any prompt write: if cancel fails and the
                # prompt already changed, a retry sees prompt_changed=False and
                # skips cancel, while request_approval reuses the old Mongo row.
                cancelled = 0
                message_store = getattr(orchestrator, "message_store", None)
                if message_store is not None:
                    try:
                        cancelled = await message_store.cancel_pending_approvals_for_project(
                            project_id
                        )
                    except Exception as exc:
                        logger.warning(
                            "[APPROVAL] project_id=%s — cancel pending on resume prompt change failed: %s",
                            project_id,
                            exc,
                        )
                        raise HTTPException(
                            status_code=503,
                            detail="Failed to invalidate pending approvals before prompt change",
                        ) from exc
                try:
                    cleared = orchestrator.approvals.clear_project_approvals(project_id)
                except Exception as exc:
                    logger.warning(
                        "[APPROVAL] project_id=%s — clear on resume prompt change failed: %s",
                        project_id,
                        exc,
                    )
                    raise HTTPException(
                        status_code=503,
                        detail="Failed to invalidate cached approvals before prompt change",
                    ) from exc
                logger.info(
                    "[APPROVAL] project_id=%s run_id=%s cleared=%s cancelled_pending=%s reason=resume_prompt_changed",
                    project_id,
                    project.get("run_id"),
                    cleared,
                    cancelled,
                )
            try:
                project["user_prompt"] = new_prompt
            except Exception:
                pass
            try:
                if sc is not None:
                    sc._cache["user_prompt"] = new_prompt
                    await sc._sync_to_db()
            except Exception:
                pass
            try:
                if storage:
                    await storage.save_project(project_id, {
                        "user_prompt": new_prompt,
                        "title": project.get("title", "Untitled Project"),
                        "status": project.get("status") or "initialized",
                        "current_phase": project.get("current_phase") or "requirements",
                        "approval_mode": project.get("approval_mode", "human"),
                        "tenant_id": project.get("tenant_id"),
                        "created_at": project.get("created_at"),
                        "metadata": project.get("metadata", {}),
                    })
            except Exception:
                pass

    try:
        await event_emitter.emit(
            "project_started",
            project.get("run_id"),
            {"project_id": project_id, "user_prompt": project.get("user_prompt", "")},
        )
    except Exception:
        pass

    status = await _spawn_resume_workflow_locked(
        orchestrator,
        project_id,
        log_tag="resume",
        explicit_bifrost_key=override_key,
    )
    return {"status": status}
