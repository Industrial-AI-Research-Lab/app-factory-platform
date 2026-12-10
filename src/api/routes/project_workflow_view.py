"""Engine-parity workflow read for the project page: no config-tenant lookup, no seed/fallback."""

from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException

from api.auth.middleware import require_auth
from api.auth.tenant_context import TenantContext, get_tenant_context
from api.auth.tenant_guard import verify_project_tenant
from api.deps import get_message_store, get_storage
from orchestration.project_configuration import (
    ProjectConfigurationMissingError,
    library_editor_target,
    log_configuration_source,
    referenced_configuration_id,
    require_project_configuration,
)
from orchestration.project_workflow import resolve_project_workflow
from storage.checkpoint_store import CheckpointStore

router = APIRouter(
    prefix="/api/projects", tags=["projects"], dependencies=[Depends(require_auth)]
)


def _iso_utc(value: Any) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()
    return str(value)


def _public_workflow(doc: dict) -> dict:
    return {
        "id": str(doc.get("_id")),
        "name": doc.get("name"),
        "display_name": doc.get("display_name"),
        "tenant_id": doc.get("tenant_id"),
        "updated_at": _iso_utc(doc.get("updated_at")),
        "nodes": doc.get("nodes") or [],
        "edges": doc.get("edges") or [],
    }


async def _workflow_from_restored_run(storage, message_store, project_id: str) -> Optional[dict]:
    # Same gate as Orchestrator._load_workflow_definition: only restored runs
    # pin the engine to binding["workflow_def"].
    if not message_store:
        return None
    run = await storage.get_active_run(project_id)
    if not run or not run.get("restored_from") or not run.get("run_id"):
        return None
    binding = await CheckpointStore(storage, message_store).get_binding(run["run_id"])
    if not binding:
        return None
    workflow = binding.get("workflow_def")
    return workflow if isinstance(workflow, dict) else None


@router.get("/{project_id}/workflow")
async def get_project_workflow(
    project_id: str,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
):
    storage = get_storage()
    if not storage:
        raise HTTPException(status_code=500, detail="Storage not initialized")

    project = await storage.load_project(project_id)
    await verify_project_tenant(project, tenant_ctx)

    if referenced_configuration_id(project):
        log_configuration_source(project_id, "project")
        try:
            document = await require_project_configuration(storage, project)
        except ProjectConfigurationMissingError:
            return {
                "state": "deleted",
                "workflow_id": referenced_configuration_id(project),
                "workflow": None,
            }
        workflow = document.get("workflow") if isinstance(document.get("workflow"), dict) else None
        if not workflow:
            return {
                "state": "deleted",
                "workflow_id": referenced_configuration_id(project),
                "workflow": None,
            }
        public = _public_workflow(workflow)
        target = await library_editor_target(
            storage, workflow, str(project.get("tenant_id") or "")
        )
        if target is None:
            public["id"] = None
        else:
            public["id"] = target["id"]
            public["tenant_id"] = target["tenant_id"]
        return {
            "state": "found",
            "workflow_id": str(workflow.get("_id") or project.get("workflow_id") or ""),
            "workflow": public,
        }

    log_configuration_source(project_id, "library")
    frozen = await _workflow_from_restored_run(
        storage, get_message_store(), project_id
    )
    if frozen is not None:
        return {
            "state": "found",
            "workflow_id": str(frozen.get("_id") or project.get("workflow_id") or ""),
            "workflow": _public_workflow(frozen),
        }

    workflow_id = project.get("workflow_id") if project else None
    if not workflow_id:
        return {"state": "not_recorded", "workflow_id": None, "workflow": None}

    workflow = await resolve_project_workflow(
        storage, str(workflow_id), str(project.get("tenant_id") or "")
    )
    if not workflow:
        return {
            "state": "deleted",
            "workflow_id": str(workflow_id),
            "workflow": None,
        }

    return {
        "state": "found",
        "workflow_id": str(workflow.get("_id") or workflow_id),
        "workflow": _public_workflow(workflow),
    }
