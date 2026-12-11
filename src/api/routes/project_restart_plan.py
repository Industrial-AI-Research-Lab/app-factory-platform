from __future__ import annotations

from llm.selected_model_routes import SelectedModelRoute

import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import HTTPException
from llm.connection_resolver import ConnectionResolutionError, resolve_connection_profile

from api.auth.tenant_context import TenantContext
from api.routes.project_launch import resolve_launch_model, verify_workflow_tenant
from orchestration.project_configuration import (
    ProjectConfigurationMissingError,
    log_configuration_source,
    referenced_configuration_id,
    require_project_configuration,
    workflow_display_name,
)
from orchestration.project_workflow import resolve_project_workflow
from storage.file_attachment_store import FileAttachmentStore
from storage.file_blob_store import FileBlobStore

logger = logging.getLogger(__name__)


def _to_naive_utc(value: Any) -> Optional[datetime]:
    """Normalizes a Mongo datetime (aware or naive) or a sanitized ISO string
    into a naive-UTC datetime, so mixed naive/aware sources compare cleanly."""
    if value is None:
        return None
    if isinstance(value, str):
        try:
            value = datetime.fromisoformat(value)
        except ValueError:
            return None
    if not isinstance(value, datetime):
        return None
    if value.tzinfo is not None:
        value = value.astimezone(timezone.utc).replace(tzinfo=None)
    return value


def _modified_after_launch(candidate_updated_at: Any, source_created_at: Any) -> bool:
    updated = _to_naive_utc(candidate_updated_at)
    created = _to_naive_utc(source_created_at)
    if updated is None or created is None:
        return False
    return updated > created


async def _load_initial_message(message_store, project_id: str) -> Optional[dict]:
    if not message_store:
        return None
    messages = await message_store.get_messages(
        project_id, limit=1, only_types=["user"]
    )
    return messages[0] if messages else None


async def _load_initial_attachments(
    storage, message_store, tenant_id: str, project_id: str
) -> list[dict[str, Any]]:
    initial = await _load_initial_message(message_store, project_id)
    initial_id = (initial or {}).get("id")
    if not initial_id or not tenant_id:
        return []
    store = FileAttachmentStore(storage, FileBlobStore.from_env())
    return await store.list_user_attachments_for_messages(
        tenant_id=tenant_id, project_id=project_id, message_ids=[initial_id]
    )


@dataclass
class RestartPlan:
    source: dict
    restart_tenant_id: str
    workflow_doc: Optional[dict]
    run_config_doc: Optional[Any]
    attachments: list[dict]
    project_configuration: Optional[dict] = None


async def resolve_restart_plan(
    storage, message_store, source: dict, tenant_ctx: TenantContext
) -> RestartPlan:
    """Performs no writes. Raises 409 listing every missing reference at once,
    and 403 when a library workflow belongs to another tenant. A referenced
    configuration is copied for the caller; a missing one is a 409, with no
    library workflow in its place."""
    restart_tenant_id = source.get("tenant_id") or tenant_ctx.tenant_id

    missing: list[str] = []
    messages: list[str] = []

    workflow_doc: Optional[dict] = None
    project_configuration: Optional[dict] = None
    configuration_id = referenced_configuration_id(source)
    if configuration_id:
        # The snapshot is what this project runs. A library workflow_id is not
        # required, and a missing or foreign one is not a substitute.
        log_configuration_source(source.get("project_id"), "project")
        try:
            stored = await require_project_configuration(storage, source)
        except ProjectConfigurationMissingError as exc:
            missing.append("configuration")
            messages.append(str(exc))
        else:
            workflow = stored.get("workflow")
            if not isinstance(workflow, dict):
                missing.append("configuration")
                messages.append(
                    f"Configuration '{configuration_id}' used by the original launch has no workflow"
                )
            else:
                project_configuration = {
                    "workflow": workflow,
                    "agents": stored.get("agents"),
                    "generator_id": stored.get("generator_id"),
                }
                workflow_doc = workflow
    else:
        log_configuration_source(source.get("project_id"), "library")
        workflow_id = source.get("workflow_id")
        if not workflow_id:
            missing.append("workflow")
            messages.append("The original launch ran without a workflow")
        else:
            workflow_doc = await resolve_project_workflow(
                storage, workflow_id, restart_tenant_id
            )
            if not workflow_doc:
                missing.append("workflow")
                messages.append(
                    f"Workflow '{workflow_id}' used by the original launch no longer exists"
                )
            else:
                # A stored workflow_id doesn't prove this tenant may run it: the
                # source may have launched before launches checked the workflow's
                # tenant, or have no tenant_id of its own.
                verify_workflow_tenant(
                    workflow_doc, workflow_id, restart_tenant_id, is_root=tenant_ctx.is_root
                )

    run_config_doc = None
    run_config_id = source.get("run_config_id")
    if run_config_id:
        store = getattr(storage, "run_config_store", None)
        run_config_doc = await store.get_config(run_config_id) if store else None
        if not run_config_doc:
            missing.append("run_config")
            messages.append(
                f"Run config '{run_config_id}' used by the original launch no longer exists"
            )

    attachments = await _load_initial_attachments(
        storage, message_store, restart_tenant_id, source.get("project_id", "")
    )
    missing_files: list[str] = []
    blob_store = FileBlobStore.from_env()
    if attachments and not blob_store.is_configured():
        logger.warning(
            "[RESTART] project_id=%s — object storage not configured, skipping launch-file existence check",
            source.get("project_id"),
        )
    elif attachments:
        for attachment in attachments:
            object_key = attachment.get("object_key")
            head = await blob_store.head_blob(object_key) if object_key else None
            if head is None:
                missing_files.append(
                    attachment.get("filename")
                    or attachment.get("_id")
                    or "unknown file"
                )
    if missing_files:
        missing.append("files")
        for filename in missing_files:
            messages.append(f"Launch file '{filename}' is missing from storage")

    if missing:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "restart_reference_missing",
                "missing": missing,
                "message": "; ".join(messages) + "; the project cannot be restarted",
            },
        )

    return RestartPlan(
        source=source,
        restart_tenant_id=restart_tenant_id,
        workflow_doc=workflow_doc,
        run_config_doc=run_config_doc,
        attachments=attachments,
        project_configuration=project_configuration,
    )


def workflow_summary(plan: RestartPlan) -> Optional[dict]:
    if plan.project_configuration is not None:
        workflow = plan.workflow_doc or {}
        return {
            "id": None,
            "name": workflow_display_name(workflow) or "",
            "updated_at": None,
            "modified_after_launch": False,
        }
    if not plan.source.get("workflow_id"):
        return None
    workflow = plan.workflow_doc or {}
    return {
        "id": workflow.get("_id") or plan.source.get("workflow_id"),
        "name": workflow.get("display_name")
        or workflow.get("name")
        or str(workflow.get("_id") or ""),
        "updated_at": workflow.get("updated_at"),
        "modified_after_launch": _modified_after_launch(
            workflow.get("updated_at"), plan.source.get("created_at")
        ),
    }


def run_config_summary(plan: RestartPlan) -> Optional[dict]:
    if not plan.source.get("run_config_id"):
        return None
    config = plan.run_config_doc
    return {
        "id": config.id,
        "name": config.name,
        "updated_at": config.updated_at,
        "modified_after_launch": _modified_after_launch(
            config.updated_at, plan.source.get("created_at")
        ),
    }


async def model_summary(plan: RestartPlan, storage) -> Optional[dict]:
    if plan.source.get("run_config_id"):
        return None
    available = None
    model_id = plan.source.get("model_id")
    if model_id:
        try:
            await resolve_connection_profile(
                storage,
                plan.restart_tenant_id,
                model_id=(
                    SelectedModelRoute(
                        plan.source["llm_connection_identity"]["native_model_id"]
                    )
                    if (plan.source.get("llm_connection_identity") or {}).get("slug")
                    == "system"
                    and plan.source["llm_connection_identity"].get("native_model_id")
                    else model_id
                ),
            )
            available = True
        except ConnectionResolutionError as exc:
            available = False
            logger.warning(
                "[RESTART] model=%s tenant=%s availability=%s",
                model_id, plan.restart_tenant_id, exc.code,
            )
    return {
        "model_id": plan.source.get("model_id"),
        "available": available,
        "force_model": bool(plan.source.get("force_model")),
        "reasoning_effort": plan.source.get("reasoning_effort"),
        "temperature": plan.source.get("temperature"),
    }


async def resolve_restart_model(storage, plan: RestartPlan):
    """A run_config launch re-resolves its model like a fresh launch: its stored
    model_id is the tenant default of launch day, already forced, so replaying
    it would pin a stale model. Without a run_config the stored model params
    replay verbatim, with no tenant-default backfill."""
    source = plan.source
    run_config_id = source.get("run_config_id")
    if run_config_id:
        model_id, force_model, apply_default = None, False, True
        reasoning_effort, temperature = None, None
    else:
        model_id = source.get("model_id")
        force_model = bool(source.get("force_model"))
        apply_default = False
        reasoning_effort = source.get("reasoning_effort")
        temperature = source.get("temperature")

    (
        override_key,
        model_override,
        fallback_models_override,
        force_model_resolved,
    ) = await resolve_launch_model(
        storage,
        plan.restart_tenant_id,
        None,
        model_id,
        run_config_id,
        force_model,
        apply_tenant_default_model=apply_default,
    )
    return (
        override_key,
        model_override,
        fallback_models_override,
        force_model_resolved,
        reasoning_effort,
        temperature,
    )
