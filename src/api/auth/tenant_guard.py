"""Tenant isolation guards for project-scoped endpoints."""

from fastapi import HTTPException
from typing import Any

from api.auth.tenant_context import TenantContext
from api.deps import get_storage


async def verify_project_tenant(
    project: dict | None,
    tenant_ctx: TenantContext,
    *,
    label: str = "Project",
) -> dict:
    """Verify that the loaded project belongs to the caller's tenant."""
    if not project:
        raise HTTPException(status_code=404, detail=f"{label} not found")

    if tenant_ctx.is_root:
        return project

    project_tenant = project.get("tenant_id")
    if not project_tenant or project_tenant != tenant_ctx.tenant_id:
        raise HTTPException(status_code=404, detail=f"{label} not found")

    return project


async def verify_restart_authorization(
    project: dict | None,
    tenant_ctx: TenantContext,
    *,
    label: str = "Project",
) -> dict:
    """Root gets 403 here instead of verify_project_tenant's cross-tenant pass:
    a restart runs under the caller's tenant, so root can see another tenant's
    project but not restart it. Non-root keeps the ordinary 404.
    """
    if not project:
        raise HTTPException(status_code=404, detail=f"{label} not found")

    project_tenant = project.get("tenant_id")
    if not tenant_ctx.is_root:
        if not project_tenant or project_tenant != tenant_ctx.tenant_id:
            raise HTTPException(status_code=404, detail=f"{label} not found")
        return project

    if project_tenant and project_tenant != tenant_ctx.tenant_id:
        raise HTTPException(
            status_code=403,
            detail=(
                f"{label} belongs to tenant '{project_tenant}'. Restart runs "
                f"under your tenant '{tenant_ctx.tenant_id}'. Sign in as a "
                f"user of tenant '{project_tenant}' to restart it."
            ),
        )
    return project


async def load_authorized_project(
    project_id: str,
    tenant_ctx: TenantContext,
    *,
    label: str = "Project",
) -> tuple[Any, dict]:
    """Load project from storage and enforce tenant isolation."""
    storage = get_storage()
    if not storage:
        raise HTTPException(status_code=500, detail="Storage not initialized")
    db_project = await storage.load_project(project_id)
    await verify_project_tenant(db_project, tenant_ctx, label=label)
    return storage, db_project
