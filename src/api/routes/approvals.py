"""Approval routes"""

from fastapi import APIRouter, Depends, HTTPException, Request
from api.auth.middleware import require_auth
from api.auth.tenant_context import TenantContext, get_tenant_context
from api.auth.tenant_guard import verify_project_tenant
from pydantic import BaseModel
from typing import Any, Optional
import logging
from datetime import datetime

from api.deps import get_orchestrator, get_storage, get_message_store
from llm.connection_profile import (
    bind_project_bifrost_key,
    reset_connection_routing_context,
    set_connection_routing_context,
)
from orchestration.workflow_task_lifecycle import ResumeBlockedLookupError
logger = logging.getLogger(__name__)

router = APIRouter(tags=["approvals"], dependencies=[Depends(require_auth)])


async def _ensure_runtime_for_approval(orchestrator, project_id: str) -> None:
    """Spawn parked runtime before resolving approval; refuse if resume is blocked.

    If a live workflow already exists, ensure is a no-op (returns False) — that is OK.
    If none exists and spawn is blocked/fails, do not resolve the one-shot approval.
    """
    existing = orchestrator.project_tasks.get(project_id)
    if existing is not None and not existing.done():
        return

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

    spawned = await orchestrator.ensure_workflow_running(project_id)
    if spawned:
        return
    existing = orchestrator.project_tasks.get(project_id)
    if existing is not None and not existing.done():
        return
    raise HTTPException(
        status_code=409,
        detail="Cannot start workflow runtime to resolve approval",
    )


class ApprovalRequest(BaseModel):
    approved: bool
    feedback: Optional[str] = None
    expected_version: Optional[int] = None
    expected_data: Optional[dict[str, Any]] = None
    interaction_response: Optional[dict[str, Any]] = None


@router.post("/api/projects/{project_id}/approve/{approval_type}")
async def approve_gate(
    project_id: str,
    approval_type: str,
    approval: ApprovalRequest,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
    req: Request = None,
):
    """Approve or reject an approval gate (legacy type-based endpoint)."""
    orchestrator = get_orchestrator()
    storage = get_storage()
    message_store = get_message_store()
    
    if not orchestrator:
        raise HTTPException(status_code=500, detail="Orchestrator not initialized")
    if not storage:
        raise HTTPException(status_code=500, detail="Storage not initialized")

    db_project = await storage.load_project(project_id)
    await verify_project_tenant(db_project, tenant_ctx)

    approval_id = f"{project_id}_{approval_type}"

    # Restart-safe: reconstruct from messages (single source of truth)
    if approval_id not in orchestrator.pending_approvals:
        if not message_store:
            raise HTTPException(status_code=404, detail="Approval not found")
        db_approval = await message_store.get_approval_by_id(approval_id)
        if not db_approval or (db_approval.get("status") != "pending"):
            raise HTTPException(status_code=404, detail="Approval not found")
        orchestrator.pending_approvals.setdefault(approval_id, db_approval)

    if project_id not in orchestrator.active_projects:
        async with orchestrator.projects.get_lock(project_id):
            if project_id not in orchestrator.active_projects:
                await _reconstruct_project(project_id, orchestrator, storage, tenant_ctx=tenant_ctx)

    project = orchestrator.active_projects.get(project_id) or {}
    identity = project.get("llm_connection_identity") or db_project.get("llm_connection_identity") or {}
    routing_token = set_connection_routing_context(
        storage,
        str(db_project.get("tenant_id") or tenant_ctx.tenant_id),
        bind_project_bifrost_key(
            project, req.headers.get("x-bf-vk") if req else None
        ),
        pinned_connection_slug=identity.get("slug"),
        pinned_model_id=identity.get("model_id"),
        pinned_native_model_id=identity.get("native_model_id"),
    )
    try:
        from orchestration.approval_decisions import resolve_pending
        from orchestration.approval_records import ApprovalError
        try:
            result = await resolve_pending(orchestrator=orchestrator,
                message_store=message_store, project_id=project_id, approval_id=approval_id,
                approved=approval.approved, feedback=approval.feedback,
                interaction_response=approval.interaction_response,
                expected_data=approval.expected_data,
                ensure_runtime=_ensure_runtime_for_approval,
                ensure_deploy=_maybe_respawn_deploy_executor)
        except ApprovalError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
        await _persist_resolution_interaction_response(orchestrator=orchestrator,
            project_id=project_id, approval_id=approval_id,
            approval_type=approval_type,
            approval_data=result["updated_data"], approval=approval)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        reset_connection_routing_context(routing_token)


@router.post("/api/projects/{project_id}/approvals/{approval_id}/resolve")
async def resolve_approval_simple(
    project_id: str,
    approval_id: str,
    approval: ApprovalRequest,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
    req: Request = None,
):
    """Resolve an approval by UUID without requiring run_id (for approvals without run context)."""
    orchestrator = get_orchestrator()
    storage = get_storage()
    message_store = get_message_store()
    
    if not orchestrator:
        raise HTTPException(status_code=500, detail="Orchestrator not initialized")
    if not storage:
        raise HTTPException(status_code=500, detail="Storage not initialized")

    db_project = await storage.load_project(project_id)
    await verify_project_tenant(db_project, tenant_ctx)

    approval_obj = orchestrator.pending_approvals.get(approval_id)
    if not approval_obj:
        if not message_store:
            raise HTTPException(status_code=404, detail="Approval not found")
        db_approval = await message_store.get_approval_by_id(approval_id)
        if not db_approval or (db_approval.get("status") != "pending"):
            raise HTTPException(status_code=404, detail="Approval not found")
        approval_obj = db_approval
    
    if approval_obj.get("project_id") != project_id:
        raise HTTPException(status_code=403, detail="Approval does not belong to this project")

    if approval_id not in orchestrator.pending_approvals:
        orchestrator.pending_approvals[approval_id] = approval_obj

    if project_id not in orchestrator.active_projects:
        async with orchestrator.projects.get_lock(project_id):
            if project_id not in orchestrator.active_projects:
                await _reconstruct_project(
                    project_id,
                    orchestrator,
                    storage,
                    run_id=approval_obj.get("run_id"),
                    tenant_ctx=tenant_ctx,
                )

    project = orchestrator.active_projects.get(project_id) or {}
    identity = project.get("llm_connection_identity") or db_project.get("llm_connection_identity") or {}
    routing_token = set_connection_routing_context(
        storage,
        str(db_project.get("tenant_id") or tenant_ctx.tenant_id),
        bind_project_bifrost_key(
            project, req.headers.get("x-bf-vk") if req else None
        ),
        pinned_connection_slug=identity.get("slug"),
        pinned_model_id=identity.get("model_id"),
        pinned_native_model_id=identity.get("native_model_id"),
    )
    try:
        from orchestration.approval_decisions import resolve_pending
        from orchestration.approval_records import ApprovalError
        try:
            result = await resolve_pending(orchestrator=orchestrator,
                message_store=message_store, project_id=project_id, approval_id=approval_id,
                approved=approval.approved, feedback=approval.feedback,
                interaction_response=approval.interaction_response,
                expected_data=approval.expected_data,
                ensure_runtime=_ensure_runtime_for_approval,
                ensure_deploy=_maybe_respawn_deploy_executor)
        except ApprovalError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
        await _persist_resolution_interaction_response(orchestrator=orchestrator,
            project_id=project_id, approval_id=approval_id,
            approval_type=_approval_type_for_record(approval_obj, 'approval'),
            approval_data=result["updated_data"], approval=approval)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        reset_connection_routing_context(routing_token)


@router.post("/api/projects/{project_id}/runs/{run_id}/approvals/{approval_id}/resolve")
async def resolve_approval(
    project_id: str,
    run_id: str,
    approval_id: str,
    approval: ApprovalRequest,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
    req: Request = None,
):
    """Resolve an approval by its UUID id (Milestone 4: per-instance approvals)."""
    orchestrator = get_orchestrator()
    storage = get_storage()
    message_store = get_message_store()
    
    if not orchestrator:
        raise HTTPException(status_code=500, detail="Orchestrator not initialized")
    if not storage:
        raise HTTPException(status_code=500, detail="Storage not initialized")

    db_project = await storage.load_project(project_id)
    await verify_project_tenant(db_project, tenant_ctx)

    approval_obj = orchestrator.pending_approvals.get(approval_id)
    if not approval_obj:
        if not message_store:
            raise HTTPException(status_code=404, detail="Approval not found")
        db_approval = await message_store.get_approval_by_id(approval_id)
        if not db_approval or (db_approval.get("status") != "pending"):
            raise HTTPException(status_code=404, detail="Approval not found")
        approval_obj = db_approval
    
    if approval_obj.get("run_id") != run_id or approval_obj.get("project_id") != project_id:
        raise HTTPException(status_code=403, detail="Approval does not belong to this run")

    if approval_id not in orchestrator.pending_approvals:
        orchestrator.pending_approvals[approval_id] = approval_obj

    if project_id not in orchestrator.active_projects:
        async with orchestrator.projects.get_lock(project_id):
            if project_id not in orchestrator.active_projects:
                await _reconstruct_project(project_id, orchestrator, storage, run_id=run_id, tenant_ctx=tenant_ctx)

    project = orchestrator.active_projects.get(project_id) or {}
    identity = project.get("llm_connection_identity") or db_project.get("llm_connection_identity") or {}
    routing_token = set_connection_routing_context(
        storage,
        str(db_project.get("tenant_id") or tenant_ctx.tenant_id),
        bind_project_bifrost_key(
            project, req.headers.get("x-bf-vk") if req else None
        ),
        pinned_connection_slug=identity.get("slug"),
        pinned_model_id=identity.get("model_id"),
        pinned_native_model_id=identity.get("native_model_id"),
    )
    try:
        from orchestration.approval_decisions import resolve_pending
        from orchestration.approval_records import ApprovalError
        try:
            result = await resolve_pending(orchestrator=orchestrator,
                message_store=message_store, project_id=project_id, approval_id=approval_id,
                approved=approval.approved, feedback=approval.feedback,
                interaction_response=approval.interaction_response,
                expected_data=approval.expected_data, run_id=run_id,
                ensure_runtime=_ensure_runtime_for_approval,
                ensure_deploy=_maybe_respawn_deploy_executor)
        except ApprovalError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
        await _persist_resolution_interaction_response(orchestrator=orchestrator,
            project_id=project_id, approval_id=approval_id,
            approval_type=_approval_type_for_record(approval_obj, 'approval'),
            approval_data=result["updated_data"], approval=approval)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        reset_connection_routing_context(routing_token)


@router.post("/api/projects/{project_id}/refine")
@router.post("/api/projects/{project_id}/refine/{approval_type}")
async def refine_approval(
    project_id: str,
    approval_type: str,
    request: dict,
    req: Request = None,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
):
    """Refine requirements/plan based on user feedback (HTTP entry).

    Thin wrapper: enforce tenant isolation, then hand off to
    `_refine_approval_core`. Body is shared with `intent_router`'s in-process
    feedback path. See the contract block on `_refine_approval_core` for why
    the split exists.
    """
    storage = get_storage()
    if not storage:
        raise HTTPException(status_code=500, detail="Storage not initialized")
    db_project = await storage.load_project(project_id)
    await verify_project_tenant(db_project, tenant_ctx)

    identity = db_project.get("llm_connection_identity") or {}
    routing_token = set_connection_routing_context(
        storage,
        str(db_project.get("tenant_id") or tenant_ctx.tenant_id),
        bind_project_bifrost_key(
            get_orchestrator().active_projects.get(project_id) if get_orchestrator() else None,
            req.headers.get("x-bf-vk") if req else None,
        ),
        pinned_connection_slug=identity.get("slug"),
        pinned_model_id=identity.get("model_id"),
        pinned_native_model_id=identity.get("native_model_id"),
    )
    try:
        return await _refine_approval_core(
            project_id=project_id,
            approval_type=approval_type,
            feedback=request.get("feedback", "") or "",
            approval_id_hint=request.get("approval_id"),
            interaction_response=request.get("interaction_response"),
            expected_data=request.get("expected_data"),
        )
    finally:
        reset_connection_routing_context(routing_token)


async def _refine_approval_core(*, project_id, approval_type, feedback='',
                                approval_id_hint=None, feedback_already_persisted=False,
                                interaction_response=None, expected_data=None):
    from orchestration.approval_refinement import refine_approval as refine
    from orchestration.approval_records import ApprovalError
    try:
        return await refine(orchestrator=get_orchestrator(), storage=get_storage(),
            message_store=get_message_store(), project_id=project_id,
            approval_type=approval_type, feedback=feedback, approval_id_hint=approval_id_hint,
            feedback_already_persisted=feedback_already_persisted,
            interaction_response=interaction_response, expected_data=expected_data,
            persist_interaction=_persist_interaction_response)
    except ApprovalError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

def _approval_type_for_record(approval_obj: Optional[dict], fallback: str) -> str:
    if not isinstance(approval_obj, dict):
        return fallback
    return (
        approval_obj.get("subtype")
        or approval_obj.get("gate_type")
        or approval_obj.get("type")
        or ((approval_obj.get("data") or {}).get("gate_label"))
        or fallback
    )


async def _persist_resolution_interaction_response(
    *,
    orchestrator,
    project_id: str,
    approval_id: str,
    approval_type: str,
    approval_data: dict,
    approval: ApprovalRequest,
) -> None:
    if not isinstance(approval.interaction_response, dict) or not approval.interaction_response:
        return
    project = orchestrator.active_projects.get(project_id) or {}
    shared_context = project.get("shared_context")
    if shared_context is None:
        logger.warning(
            "[APPROVAL] approval_id=%s typed_interaction=true - active project has no shared_context",
            approval_id,
        )
        return
    await _persist_interaction_response(
        shared_context=shared_context,
        approval_id=approval_id,
        approval_type=approval_type,
        approval_data=approval_data,
        feedback=approval.feedback or "",
        interaction_response=approval.interaction_response,
    )


async def _persist_interaction_response(
    *,
    shared_context,
    approval_id: str,
    approval_type: str,
    approval_data: dict,
    feedback: str,
    interaction_response: Optional[dict[str, Any]],
) -> None:
    """Append a typed HITL response to SharedContext custom_context.

    The natural-language feedback stays in the messages collection so agents
    see it in conversation history. The structured response is stored as a
    project-scoped context key so typed gates can be audited and future nodes
    can opt into reading it via `reads`.
    """
    if not isinstance(interaction_response, dict) or not interaction_response:
        return
    if not hasattr(shared_context, "write_context_key"):
        logger.warning(
            "[APPROVAL] approval_id=%s typed_interaction=true - shared_context has no write path",
            approval_id,
        )
        return

    history: list[dict[str, Any]] = []
    reader = getattr(shared_context, "read_context_key_async", None)
    fallback_reader = getattr(shared_context, "read_context_key", None)
    try:
        if callable(reader):
            existing = await reader("hitl_feedback_history", default=[])
        elif callable(fallback_reader):
            existing = fallback_reader("hitl_feedback_history", default=[])
        else:
            existing = []
        if isinstance(existing, list):
            history = list(existing)
    except Exception as e:
        logger.warning(
            "[APPROVAL] approval_id=%s typed_interaction=true - failed to read feedback history: %s",
            approval_id,
            e,
        )

    entry = {
        "approval_id": approval_id,
        "approval_type": approval_type,
        "gate_node_id": approval_data.get("gate_node_id"),
        "gate_label": approval_data.get("gate_label"),
        "interaction_type": interaction_response.get("interaction_type")
        or interaction_response.get("type")
        or (approval_data.get("interaction_schema") or {}).get("type"),
        "decision": interaction_response.get("decision"),
        "feedback": feedback,
        "response": interaction_response,
        "created_at": datetime.utcnow().isoformat(),
    }
    history.append(entry)
    await shared_context.write_context_key("hitl_feedback_history", history[-50:])
    await _persist_research_hitl_projection(
        shared_context=shared_context,
        approval_data=approval_data,
        entry=entry,
    )


async def _persist_research_hitl_projection(
    *,
    shared_context,
    approval_data: dict,
    entry: dict,
) -> None:
    interaction_type = entry.get("interaction_type")
    response = entry.get("response") if isinstance(entry.get("response"), dict) else {}
    if interaction_type == "literature_selection_review":
        selected_ids = [
            str(item)
            for item in response.get("selected_paper_ids", [])
            if str(item).strip()
        ] if isinstance(response.get("selected_paper_ids"), list) else []
        papers = _collect_literature_papers(approval_data)
        selected_papers = [
            paper for paper in papers
            if not selected_ids or _paper_matches_selected_id(paper, selected_ids)
        ]
        await shared_context.write_context_key(
            "approved_literature",
            {
                "decision": response.get("decision"),
                "selected_paper_ids": selected_ids,
                "selected_papers": selected_papers,
                "download_selected": bool(response.get("download_selected")),
                "feedback": entry.get("feedback", ""),
                "approval_id": entry.get("approval_id"),
                "created_at": entry.get("created_at"),
            },
        )
    elif interaction_type == "research_answer_review":
        await shared_context.write_context_key(
            "research_answer_review",
            {
                "decision": response.get("decision"),
                "require_sources": bool(response.get("require_sources")),
                "feedback": entry.get("feedback", ""),
                "approval_id": entry.get("approval_id"),
                "created_at": entry.get("created_at"),
            },
        )


def _collect_literature_papers(approval_data: dict) -> list[dict[str, Any]]:
    snapshot = approval_data.get("context_snapshot") if isinstance(approval_data, dict) else {}
    sources = [
        (snapshot or {}).get("literature") if isinstance(snapshot, dict) else None,
        (snapshot or {}).get("search_results") if isinstance(snapshot, dict) else None,
        (snapshot or {}).get("research_answer") if isinstance(snapshot, dict) else None,
    ]
    papers: list[dict[str, Any]] = []
    seen: set[str] = set()
    for source in sources:
        if not isinstance(source, dict):
            continue
        for candidate in _paper_candidates_from_source(source):
            key = _paper_identity(candidate, len(papers)).lower()
            if key in seen:
                continue
            seen.add(key)
            paper = dict(candidate)
            paper.setdefault("id", _paper_identity(candidate, len(papers)))
            papers.append(paper)
    return papers


def _paper_candidates_from_source(source: dict) -> list[dict[str, Any]]:
    raw_candidates = []
    for key in ("papers", "results", "items"):
        value = source.get(key)
        if isinstance(value, list):
            raw_candidates.extend(value)
    metadata = source.get("metadata")
    if isinstance(metadata, dict) and isinstance(metadata.get("papers"), list):
        raw_candidates.extend(metadata["papers"])
    return [item for item in raw_candidates if isinstance(item, dict)]


def _paper_identity(paper: dict, index: int) -> str:
    for key in ("id", "openalex_id", "doi", "s3_key", "artifact_id", "pdf_url", "url", "title", "paper_title"):
        value = paper.get(key)
        if isinstance(value, (str, int, float)) and str(value).strip():
            return str(value).strip()
    return f"paper-{index + 1}"


def _paper_matches_selected_id(paper: dict, selected_ids: list[str]) -> bool:
    normalized = {item.lower() for item in selected_ids}
    identities = {
        _paper_identity(paper, 0).lower(),
        *{
            str(paper.get(key)).strip().lower()
            for key in ("id", "openalex_id", "doi", "s3_key", "artifact_id", "pdf_url", "url", "title", "paper_title")
            if paper.get(key) is not None and str(paper.get(key)).strip()
        },
    }
    return bool(identities & normalized)


async def _maybe_respawn_deploy_executor(
    orchestrator,
    project_id: str,
    approval_id: str,
    approval_obj: dict,
) -> None:
    """Re-spawn the deploy executor if this is a deploy approval.

    Only `gate_node_id == "deploy"` approvals (the ones seeded by
    `orchestrator._seed_deploy_approval`) need this — they keep their
    post-approval `_execute_deploy` task in RAM and a backend restart
    orphans it. Other gates (gate_req/gate_plan/gate_output) are awaited
    by the workflow FSM, which is rehydrated by `ensure_workflow_running`.

    No-op for non-deploy approvals so callers can call this
    unconditionally before the status flip.
    """
    data = approval_obj.get("data") or {}
    if data.get("gate_node_id") != "deploy":
        return
    try:
        await orchestrator._respawn_deploy_executor(project_id, approval_id, approval_obj)
    except Exception as e:
        logger.warning(
            "[DEPLOY] _maybe_respawn_deploy_executor failed for %s/%s: %s",
            project_id, approval_id, e,
        )


async def _reconstruct_project(
    project_id: str,
    orchestrator,
    storage,
    run_id: str = None,
    tenant_ctx: TenantContext | None = None,
):
    """Reconstruct project from DB into active_projects via canonical loader.

    Performs tenant verification first (the canonical loader trusts callers),
    then delegates to `orchestrator.projects.load_project_to_active` so the
    restored dict carries `workflow_id`, `model_id`, `force_model`,
    `reasoning_effort`, `run_config_id`, and a SharedContext wired with
    `message_store` and `run_config`. The previous inline reconstruction
    populated only a partial subset of these fields; on post-restart approve
    the partial dict was already in `active_projects`, so
    `Orchestrator.ensure_workflow_running` skipped its own
    `load_project_to_active` call (see orchestrator.py:268-276), and the FSM
    spawned with `workflow_id=None` → default_build fallback and no model
    overrides. `run_id` is stamped after the canonical load (canonical
    loader doesn't carry it; `ensure_workflow_running` also stamps from
    the approval, but stamping here keeps callers that only invoke
    `_reconstruct_project` correct).
    """
    if not storage:
        raise HTTPException(status_code=404, detail="Project not found")

    db_project = await storage.load_project(project_id)
    if tenant_ctx is not None:
        await verify_project_tenant(db_project, tenant_ctx)
    if not db_project:
        raise HTTPException(status_code=404, detail="Project not found")

    if run_id:
        active = await storage.get_active_run(project_id)
        if active and active["run_id"] != run_id:
            raise HTTPException(status_code=409, detail="Approval belongs to an inactive run")

    try:
        project = await orchestrator.projects.load_project_to_active(
            project_id, orchestrator.agent_pool
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load project: {e}")
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    if run_id:
        project["run_id"] = run_id

    # Stamp run_id onto the SharedContext too. The canonical loader builds
    # SharedContext without it (callers can't always know run_id at load
    # time — `ensure_workflow_running` for example only learns run_id from
    # the pending approval AFTER loading); but downstream agent emissions
    # and storage save_context calls read `sc.run_id` directly (e.g.
    # agents/base.py:754, context/shared_context.py:645). Without this
    # stamp, post-restart approval emits land with `run_id=None`.
    sc = project.get("shared_context")
    if run_id and sc is not None:
        try:
            sc.run_id = run_id
        except Exception:
            pass

    # Legacy callers (revert flow, agent_pool consumers that hold references
    # to the global prototype agents rather than the per-project clones)
    # expect the active SharedContext to be wired onto the global pool too.
    # The canonical loader creates per-project clones (project_manager.py:
    # 568-570) wired correctly; this rewire keeps the global pool in sync
    # for code paths that still read from it.
    if sc is not None:
        try:
            orchestrator._reinstate_runtime(project_id, sc)
        except Exception:
            pass
        try:
            for agent in orchestrator.agent_pool:
                agent.shared_context = sc
        except Exception:
            pass
