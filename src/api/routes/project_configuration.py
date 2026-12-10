"""Same access as GET /api/projects/{id}."""

from fastapi import APIRouter, Depends, HTTPException

from api.auth.middleware import require_auth
from api.auth.tenant_context import TenantContext, get_tenant_context
from api.auth.tenant_guard import verify_project_tenant
from api.deps import get_orchestrator, get_storage
from orchestration.project_configuration import execution_configuration
from orchestration.project_workflow import WorkflowUnavailableError

router = APIRouter(
    prefix="/api/projects", tags=["projects"], dependencies=[Depends(require_auth)]
)


@router.get("/{project_id}/configuration")
async def get_project_configuration(
    project_id: str,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
):
    storage = get_storage()
    orchestrator = get_orchestrator()
    if not storage:
        raise HTTPException(status_code=500, detail="Storage not initialized")
    if not orchestrator:
        raise HTTPException(status_code=500, detail="Orchestrator not initialized")

    project = await storage.load_project(project_id)
    await verify_project_tenant(project, tenant_ctx)
    run = await storage.get_active_run(project_id)
    project = {**project, "project_id": project_id, "run_id": (run or {}).get("run_id")}

    try:
        return await execution_configuration(orchestrator, project)
    except WorkflowUnavailableError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
