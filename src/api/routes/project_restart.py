"""Restart a project with the source project's own launch parameters."""

from __future__ import annotations

from llm.selected_model_routes import SelectedModelRoute

import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request

from api.auth.middleware import require_auth
from api.auth.tenant_context import TenantContext, get_tenant_context
from api.auth.tenant_guard import verify_restart_authorization
from api.deps import get_message_store, get_orchestrator, get_storage
from api.routes.file_attachment_events import emit_attachment_uploaded
from api.routes.project_launch import save_and_launch_workflow
from api.routes.project_restart_plan import (
    model_summary,
    resolve_restart_model,
    resolve_restart_plan,
    run_config_summary,
    workflow_summary,
)
from llm.agent_model_params import AgentModelParamsValidationError
from storage.project_slots import TenantProjectLimitError
from llm.connection_profile import (
    reset_connection_profile,
    reset_connection_routing_context,
    set_connection_profile,
    set_connection_routing_context,
)
from llm.connection_resolver import ConnectionResolutionError, resolve_connection_profile
from storage.file_attachment_store import FileAttachmentStore
from storage.file_blob_store import FileBlobStore

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/projects", tags=["projects"], dependencies=[Depends(require_auth)]
)


@router.get("/{project_id}/restart/preview")
async def preview_restart(
    project_id: str, tenant_ctx: TenantContext = Depends(get_tenant_context)
):
    storage = get_storage()
    if not storage:
        raise HTTPException(status_code=500, detail="Storage not initialized")

    source = await storage.load_project(project_id)
    await verify_restart_authorization(source, tenant_ctx, label="Project")

    message_store = get_message_store()
    plan = await resolve_restart_plan(storage, message_store, source, tenant_ctx)

    return {
        "source_project_id": project_id,
        "source_created_at": plan.source.get("created_at"),
        "user_prompt": plan.source.get("user_prompt", ""),
        "workflow": workflow_summary(plan),
        "run_config": run_config_summary(plan),
        "model": await model_summary(plan, storage),
        "approval_mode": plan.source.get("approval_mode", "human"),
        "files": [
            {
                "filename": attachment.get("filename"),
                "content_type": attachment.get("content_type"),
                "size_bytes": attachment.get("size_bytes"),
            }
            for attachment in plan.attachments
        ],
    }


@router.post("/{project_id}/restart")
async def restart_project(
    project_id: str,
    request: Request,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
):
    orchestrator = get_orchestrator()
    storage = get_storage()
    if not orchestrator:
        raise HTTPException(status_code=500, detail="Orchestrator not initialized")
    if not storage:
        raise HTTPException(status_code=500, detail="Storage not initialized")

    source = await storage.load_project(project_id)
    await verify_restart_authorization(source, tenant_ctx, label="Project")

    message_store = get_message_store()
    # Re-validate rather than trust an earlier preview: workflow/run_config/files
    # may have been deleted in between.
    plan = await resolve_restart_plan(storage, message_store, source, tenant_ctx)

    (
        _,
        model_override,
        fallback_models_override,
        force_model_resolved,
        reasoning_effort,
        temperature,
    ) = await resolve_restart_model(storage, plan)
    try:
        (
            profile,
            native_model_id,
            connection_fallbacks,
        ) = await resolve_connection_profile(
            storage,
            plan.restart_tenant_id,
            model_id=(
                SelectedModelRoute(
                    plan.source["llm_connection_identity"]["native_model_id"]
                )
                if not plan.source.get("run_config_id")
                and (plan.source.get("llm_connection_identity") or {}).get("slug")
                == "system"
                and plan.source["llm_connection_identity"].get("native_model_id")
                else model_override
            ),
            explicit_bifrost_key=request.headers.get("x-bf-vk"),
        )
    except ConnectionResolutionError as exc:
        raise HTTPException(
            status_code=422, detail={"code": exc.code, "message": exc.message}
        ) from exc

    override_key = request.headers.get("x-bf-vk")
    if connection_fallbacks is not None:
        fallback_models_override = list(connection_fallbacks)
    connection_identity = {
        "slug": profile.slug if model_override and native_model_id else None,
        "version": profile.version if model_override and native_model_id else None,
        "model_id": model_override,
        "native_model_id": native_model_id,
    }
    profile_token = set_connection_profile(profile)
    routing_token = set_connection_routing_context(
        storage,
        plan.restart_tenant_id,
        request.headers.get("x-bf-vk"),
        pinned_connection_slug=profile.slug,
        pinned_model_id=model_override,
        pinned_native_model_id=native_model_id,
    )

    configuration = plan.project_configuration
    if configuration is not None:
        configuration = {**configuration, "configuration_id": str(uuid.uuid4())}
    try:
        new_project_id = await orchestrator.start_project(
            plan.source["user_prompt"],
            approval_mode=plan.source.get("approval_mode"),
            api_key_override=override_key,
            explicit_bifrost_key=request.headers.get("x-bf-vk"),
            model_override=model_override,
            fallback_models_override=fallback_models_override,
            force_model=force_model_resolved,
            workflow_id=plan.source.get("workflow_id"),
            tenant_id=plan.restart_tenant_id,
            project_configuration=configuration,
            run_config_id=plan.source.get("run_config_id"),
            reasoning_effort=reasoning_effort,
            temperature=temperature,
            created_by=tenant_ctx.user_id,
            llm_connection_identity=connection_identity,
        )

        project_data = orchestrator.active_projects[new_project_id]
        project_data["llm_connection_identity"] = connection_identity
        project_title = project_data.get("title", "Untitled Project")

        save_data = {
            "user_prompt": plan.source["user_prompt"],
            "title": project_title,
            "status": "started",
            "current_phase": "requirements",
            "approval_mode": project_data.get("approval_mode", "human"),
            "model_id": project_data.get("model_id"),
            "force_model": bool(project_data.get("force_model")),
            "reasoning_effort": project_data.get("reasoning_effort"),
            "temperature": project_data.get("temperature"),
            "workflow_id": project_data.get("workflow_id"),
            "run_config_id": plan.source.get("run_config_id"),
            "llm_connection_identity": connection_identity,
            "created_at": project_data["created_at"],
            "metadata": {"phase": "requirements"},
            "tenant_id": plan.restart_tenant_id,
            "restarted_from": {
                "project_id": project_id,
                "title": plan.source.get("title") or "Untitled Project",
            },
        }

        async def _attach(initial):
            docs = await FileAttachmentStore(
                storage, FileBlobStore.from_env()
            ).clone_attachments_for_restart(
                tenant_id=plan.restart_tenant_id,
                dest_project_id=new_project_id,
                dest_message_id=(initial or {}).get("id"),
                dest_message_sequence=(initial or {}).get("sequence"),
                run_id=project_data.get("run_id"),
                created_by=tenant_ctx.user_id,
                attachments=plan.attachments,
            )
            for doc in docs:
                await emit_attachment_uploaded(
                    project_id=new_project_id,
                    tenant_id=plan.restart_tenant_id,
                    doc=doc,
                    run_id=project_data.get("run_id"),
                    message_id=(initial or {}).get("id"),
                )

        await save_and_launch_workflow(
            storage=storage,
            orchestrator=orchestrator,
            tenant_ctx=tenant_ctx,
            message_store=message_store,
            project_id=new_project_id,
            save_data=save_data,
            attach_files=_attach if plan.attachments else None,
        )

        return {
            "project_id": new_project_id,
            "status": "started",
            "title": project_title,
            "restarted_from": project_id,
        }
    except TenantProjectLimitError as exc:
        raise HTTPException(status_code=409, detail=exc.to_detail()) from exc
    except AgentModelParamsValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.to_detail()) from exc
    except HTTPException:
        raise
    except Exception as exc:
        logger.error(
            "[RESTART] source=%s failed: %s", project_id, exc, exc_info=True
        )
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        reset_connection_routing_context(routing_token)
        reset_connection_profile(profile_token)
