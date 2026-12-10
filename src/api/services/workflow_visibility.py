"""Which tenants' workflows a caller sees — the one rule behind every route that lists or
addresses workflows. Workflows are not inherited from ``__system__``: see the 2026-10-09
amendment to docs/adr/0002-configuration-identity-tenant-name.md.
"""

from __future__ import annotations

import logging
from typing import Iterable, List, Optional

from fastapi import Depends, Query

from api.auth.tenant_context import TenantContext, get_tenant_context
from config.agent_loader import dedupe_agent_configs_by_wire_name

logger = logging.getLogger(__name__)


def workflow_tenant_scope(
    ctx: TenantContext,
    *,
    selected: Iterable[str] = (),
    all_tenants: bool = False,
) -> Optional[frozenset[str]]:
    """``None`` means every workflow, tenantless ones included. Only root's choice counts."""
    # "" rather than None for a caller without a tenant: a None tenant would match tenantless workflows.
    own = frozenset({ctx.tenant_id or ""})
    if not ctx.is_root:
        return own
    if all_tenants:
        return None
    picked = frozenset(tenant.strip() for tenant in selected if tenant and tenant.strip())
    return picked or own


def workflow_visible_to(ctx: TenantContext, workflow: dict) -> bool:
    return ctx.is_root or (bool(ctx.tenant_id) and workflow.get("tenant_id") == ctx.tenant_id)


async def list_visible_workflows(
    storage,
    ctx: TenantContext,
    scope: Optional[frozenset[str]],
    *,
    enabled_only: bool = True,
) -> list[dict]:
    workflows = [w for w in await storage.get_workflow_definitions(tenant_ids=scope) if isinstance(w, dict)]
    if ctx.is_root or not enabled_only:
        return workflows
    # Legacy same-name twins in one tenant collapse to the newest; disabled ones drop out.
    return dedupe_agent_configs_by_wire_name(workflows, str(ctx.tenant_id), enabled_only=True)


async def requested_workflow_scope(
    tenant_id: Optional[List[str]] = Query(
        None,
        description="Root only: list these tenants' workflows (repeat for several); ignored for others",
    ),
    all_tenants: bool = Query(
        False,
        description="Root only: every tenant's workflows, __system__ and tenantless ones included",
    ),
    ctx: TenantContext = Depends(get_tenant_context),
) -> Optional[frozenset[str]]:
    if not ctx.is_root and (tenant_id or all_tenants):
        logger.warning(
            "[CONFIG-API] workflow tenant selection ignored for non-root caller user=%s tenant=%s",
            ctx.user_id,
            ctx.tenant_id,
        )
    return workflow_tenant_scope(ctx, selected=tenant_id or (), all_tenants=all_tenants)
