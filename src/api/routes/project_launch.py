import logging
from typing import Any, Optional

from fastapi import HTTPException

from api.auth.tenant_key_resolver import resolve_tenant_llm_key
from orchestration.project_configuration import (
    library_editor_target,
    log_configuration_source,
    referenced_configuration_id,
    require_project_configuration,
    workflow_display_name,
)
from orchestration.project_workflow import resolve_project_workflow
from orchestration.sandbox_lifecycle import project_sandbox_work
from storage.file_upload_validation import FileUploadError
from telemetry.tracer import create_task_with_context

logger = logging.getLogger(__name__)


async def _workflow_fields(storage, project: dict[str, Any]) -> dict[str, Any]:
    workflow_id = project.get("workflow_id")
    fields = {
        "workflow_id": workflow_id,
        "workflow_name": None,
        "resolved_workflow_id": None,
        "resolved_workflow_tenant_id": None,
    }
    try:
        if referenced_configuration_id(project):
            log_configuration_source(project.get("project_id"), "project")
            document = await require_project_configuration(storage, project)
            workflow = document.get("workflow")
            if not isinstance(workflow, dict):
                return fields
            fields["workflow_name"] = workflow_display_name(workflow)
            target = await library_editor_target(
                storage, workflow, str(project.get("tenant_id") or "")
            )
            if target:
                fields["resolved_workflow_id"] = target["id"]
                fields["resolved_workflow_tenant_id"] = target["tenant_id"]
            return fields
        log_configuration_source(project.get("project_id"), "library")
        if not workflow_id:
            return fields
        workflow = await resolve_project_workflow(
            storage, workflow_id, str(project.get("tenant_id") or "")
        )
    except Exception as exc:
        logger.warning(
            "[PROJECTS] project_id=%s workflow_id=%s — workflow lookup failed, "
            "card carries no workflow name: %s",
            project.get("project_id"),
            workflow_id,
            exc,
        )
        return fields
    if isinstance(workflow, dict) and workflow.get("_id") is not None:
        fields.update(
            workflow_name=workflow_display_name(workflow),
            resolved_workflow_id=str(workflow["_id"]),
            resolved_workflow_tenant_id=workflow.get("tenant_id"),
        )
    return fields


async def _run_config_name(storage, project: dict[str, Any]) -> str | None:
    run_config_id = project.get("run_config_id")
    if not run_config_id:
        return None
    store = getattr(storage, "run_config_store", None)
    if store is None:
        logger.warning(
            "[PROJECTS] project_id=%s run_config_id=%s — run config store unavailable, "
            "card carries no run config name",
            project.get("project_id"),
            run_config_id,
        )
        return None
    try:
        config = await store.get_config(run_config_id)
    except Exception as exc:
        logger.warning(
            "[PROJECTS] project_id=%s run_config_id=%s — run config lookup failed, "
            "card carries no run config name: %s",
            project.get("project_id"),
            run_config_id,
            exc,
        )
        return None
    return config.name if config else None


def verify_workflow_tenant(
    workflow: Optional[dict[str, Any]],
    workflow_id: str,
    tenant_id: Optional[str],
    *,
    is_root: bool,
) -> None:
    """Rejects, before any run starts, a workflow the caller may not launch. A tenant
    user launches only its own tenant's workflows; root also __system__ and tenantless
    ones, never another tenant's, whose run dies once tenant-scoped MCP tools resolve to
    nothing. A workflow that did not resolve (None) is refused as not found."""
    if not workflow:
        raise HTTPException(status_code=404, detail=f"Workflow '{workflow_id}' not found")
    wf_tenant = workflow.get("tenant_id")
    if not is_root:
        if not tenant_id or wf_tenant != tenant_id:
            raise HTTPException(
                status_code=403,
                detail=f"Workflow '{workflow_id}' is not available in tenant '{tenant_id}'",
            )
        return
    if wf_tenant not in (tenant_id, "__system__", None):
        raise HTTPException(
            status_code=403,
            detail=(
                f"Workflow '{workflow_id}' belongs to tenant '{wf_tenant}'. You are "
                f"acting in tenant '{tenant_id}'. Sign in as a user of tenant "
                f"'{wf_tenant}' to run it."
            ),
        )


def force_model_for_resolved_launch(
    force_model: Optional[bool],
    model_override: Optional[str],
    run_config_id: Optional[str],
) -> bool:
    return bool(force_model or (model_override and run_config_id))


async def resolve_launch_model(
    storage,
    tenant_id: Optional[str],
    header_key: Optional[str],
    model_id: Optional[str],
    run_config_id: Optional[str],
    force_model: bool,
    *,
    apply_tenant_default_model: bool = True,
) -> tuple[Optional[str], Optional[str], Optional[list[str]], bool]:
    """An explicit model_id wins; otherwise the tenant's Default Model fills in
    when apply_tenant_default_model is set. Returns (api_key_override,
    model_override, fallback_models_override, force_model_resolved)."""
    override_key = header_key
    model_override = model_id
    fallback_models_override: Optional[list[str]] = None

    if not override_key:
        if not tenant_id:
            raise HTTPException(status_code=401, detail="Tenant context is required")
        tenant_key, tenant_model, fallback_models_override = await resolve_tenant_llm_key(
            storage, tenant_id
        )
        if tenant_key:
            override_key = tenant_key
        if apply_tenant_default_model and not model_override and tenant_model:
            model_override = tenant_model

    force_model_resolved = force_model_for_resolved_launch(
        force_model, model_override, run_config_id
    )

    return override_key, model_override, fallback_models_override, force_model_resolved


async def project_launch_fields(storage, project: dict[str, Any]) -> dict[str, Any]:
    """Takes the stored project document, not the in-memory project: the list reads the
    stored one, and the card must report the same start time."""
    return {
        **await _workflow_fields(storage, project),
        "run_config_id": project.get("run_config_id"),
        "run_config_name": await _run_config_name(storage, project),
        "approval_mode": project.get("approval_mode"),
        "model_id": project.get("model_id"),
        "force_model": bool(project.get("force_model")),
        "reasoning_effort": project.get("reasoning_effort"),
        "temperature": project.get("temperature"),
        "tenant_id": project.get("tenant_id"),
        "restarted_from": project.get("restarted_from"),
        "created_at": project.get("created_at"),
        "updated_at": project.get("updated_at"),
        "finished_at": project.get("finished_at"),
    }


async def _initial_user_message(message_store, project_id: str) -> Optional[dict]:
    if not message_store:
        return None
    try:
        messages = await message_store.get_messages(
            project_id, limit=1, only_types=["user"]
        )
    except Exception as exc:
        logger.warning(
            "[LAUNCH] project_id=%s — initial message lookup failed: %s",
            project_id,
            exc,
        )
        return None
    return messages[0] if messages else None


async def save_and_launch_workflow(
    *,
    storage,
    orchestrator,
    tenant_ctx,
    message_store,
    project_id: str,
    save_data: dict[str, Any],
    attach_files=None,
    on_attach_failure=None,
) -> None:
    """On attach failure the project is kept, its initial message is rolled
    back and the workflow is not started; raises HTTPException with detail
    {"error", "project_id"} so the caller can still open the project."""
    pm = getattr(orchestrator, "projects", None)
    live = orchestrator.active_projects.get(project_id)
    if (
        pm is not None
        and live is not None
        and hasattr(pm, "_heal_stale_run_config_pin")
    ):
        await pm._heal_stale_run_config_pin(project_id, live)
        save_data = {**save_data, "run_config_id": live.get("run_config_id")}
    await storage.save_project(project_id, save_data, actor_id=tenant_ctx.user_id)
    # DELETE reassign can mutate memory during the save_project I/O window.
    live = orchestrator.active_projects.get(project_id)
    if live is not None and live.get("run_config_id") != save_data.get(
        "run_config_id"
    ):
        save_data = {**save_data, "run_config_id": live.get("run_config_id")}
        await storage.save_project(
            project_id, save_data, actor_id=tenant_ctx.user_id
        )
        live = orchestrator.active_projects.get(project_id) or live
    if (
        pm is not None
        and live is not None
        and hasattr(pm, "_reconcile_run_config_pin_from_mongo")
    ):
        await pm._reconcile_run_config_pin_from_mongo(project_id, live)

    if attach_files is not None:
        initial = await _initial_user_message(message_store, project_id)
        try:
            await attach_files(initial)
        except (HTTPException, FileUploadError) as exc:
            if message_store and initial and initial.get("id"):
                await message_store.delete_message_in_project(
                    project_id, initial["id"]
                )
                logger.warning(
                    "[LAUNCH] rolled back initial message=%s project=%s after "
                    "attach failure",
                    initial["id"],
                    project_id,
                )
            if on_attach_failure:
                await on_attach_failure()
            # start_project opened this project's sandbox session and no run
            # will start to close it, so an empty work scope closes it as
            # finished work would.
            async with project_sandbox_work(orchestrator, project_id):
                pass
            status_code = getattr(exc, "status_code", 500)
            detail = exc.detail if isinstance(exc, HTTPException) else str(exc)
            raise HTTPException(
                status_code=status_code,
                detail={"error": detail, "project_id": project_id},
            ) from exc

    async def _run_workflow():
        try:
            await orchestrator.run_workflow(project_id)
        except Exception:
            logger.error(
                "[LAUNCH] workflow error project_id=%s", project_id, exc_info=True
            )
            raise

    task = create_task_with_context(_run_workflow())
    try:
        orchestrator.register_workflow_task(project_id, task)
    except Exception as exc:
        logger.warning(
            "[LAUNCH] project_id=%s register_workflow_task failed: %s",
            project_id,
            exc,
        )
        task.cancel()
