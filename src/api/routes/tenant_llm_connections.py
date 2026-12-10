from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from pymongo.errors import DuplicateKeyError

from api import deps
from api.auth.middleware import require_role
from api.auth.tenant_context import TenantContext, get_tenant_context
from llm.catalog_sync import recalculate_active_prices, sync_connection
from llm.tenant_endpoint_policy import TenantEndpointError, validate_tenant_endpoint_url
from schemas.tenant_llm_connections import (
    TenantLLMConnectionCreate,
    TenantLLMConnectionPatch,
    base_url_requirement_message,
)
from storage.tenant_llm_connection_store import (
    TenantLLMConnectionVersionConflict,
    catalog_source_changed,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/tenants/{tenant_id}/llm-connections", tags=["tenant-llm-connections"])


def _store():
    storage = deps.get_storage()
    store = getattr(storage, "tenant_llm_connection_store", None) if storage else None
    if store is None:
        raise HTTPException(status_code=503, detail="LLM connection storage is unavailable")
    return storage, store


def _authorize_tenant(tenant_id: str, ctx: TenantContext) -> None:
    if ctx.tenant_id != tenant_id and not ctx.is_root:
        raise HTTPException(status_code=403, detail="Tenant access denied")


async def _attempt_sync(storage, tenant_id: str, slug: str) -> dict:
    try:
        result = await sync_connection(storage, tenant_id, slug)
        return {"sync": result}
    except Exception as exc:
        logger.warning(
            "[LLM_CATALOG] tenant_id=%s connection=%s action=refresh status=error type=%s",
            tenant_id,
            slug,
            type(exc).__name__,
        )
        return {"sync": {"status": "error", "message": "Catalog synchronization failed"}}


@router.get("", dependencies=[Depends(require_role("tenant_admin"))])
async def list_connections(
    tenant_id: str,
    ctx: TenantContext = Depends(get_tenant_context),
):
    _authorize_tenant(tenant_id, ctx)
    _, store = _store()
    return [store.public_connection(item) for item in await store.list_connections(tenant_id)]


@router.post("", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_role("tenant_admin"))])
async def create_connection(
    tenant_id: str,
    body: TenantLLMConnectionCreate,
    ctx: TenantContext = Depends(get_tenant_context),
):
    _authorize_tenant(tenant_id, ctx)
    storage, store = _store()
    try:
        await validate_tenant_endpoint_url(body.base_url)
    except TenantEndpointError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    payload = body.model_dump(mode="json")
    try:
        connection = await store.create_connection(tenant_id, body.slug, payload)
    except DuplicateKeyError as exc:
        raise HTTPException(status_code=409, detail={"code": "duplicate_slug", "message": "Connection slug already exists"}) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    result = await _attempt_sync(storage, tenant_id, body.slug)
    latest = await store.get_connection(tenant_id, body.slug)
    return {**store.public_connection(latest or connection), **result}


@router.get("/{slug}", dependencies=[Depends(require_role("tenant_admin"))])
async def get_connection(
    tenant_id: str,
    slug: str,
    ctx: TenantContext = Depends(get_tenant_context),
):
    _authorize_tenant(tenant_id, ctx)
    _, store = _store()
    connection = await store.get_connection(tenant_id, slug)
    if connection is None:
        raise HTTPException(status_code=404, detail="LLM connection not found")
    return store.public_connection(connection)


@router.patch("/{slug}", dependencies=[Depends(require_role("tenant_admin"))])
async def patch_connection(
    tenant_id: str,
    slug: str,
    body: TenantLLMConnectionPatch,
    ctx: TenantContext = Depends(get_tenant_context),
):
    _authorize_tenant(tenant_id, ctx)
    storage, store = _store()
    payload = body.model_dump(mode="json", exclude_unset=True, exclude={"version"})
    if not payload:
        raise HTTPException(status_code=422, detail="At least one connection field is required")
    before = await store.get_connection(tenant_id, slug)
    if before is None:
        raise HTTPException(status_code=404, detail="LLM connection not found")
    connection_type = payload.get("type", before.get("type"))
    requirement_message = base_url_requirement_message(connection_type)
    uses_system_env_bifrost_endpoint = (
        connection_type == "bifrost"
        and before.get("system_env_endpoint") is True
        and "base_url" not in payload
    )
    if (
        requirement_message
        and not payload.get("base_url", before.get("base_url"))
        and not uses_system_env_bifrost_endpoint
    ):
        raise HTTPException(
            status_code=422,
            detail=requirement_message,
        )
    if "base_url" in payload:
        try:
            await validate_tenant_endpoint_url(payload["base_url"])
        except TenantEndpointError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
    try:
        updated = await store.update_connection(
            tenant_id, slug, payload, expected_version=body.version
        )
    except TenantLLMConnectionVersionConflict as exc:
        raise HTTPException(status_code=409, detail={"code": "stale_version", "message": str(exc)}) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    source_changed = catalog_source_changed(before, updated)
    api_key_changed = before.get("api_key") != updated.get("api_key")
    catalog_config_changed = any(
        key in payload for key in ("model_aliases", "manual_prices", "provider_options")
    )
    result = {}
    if source_changed or api_key_changed:
        result = await _attempt_sync(storage, tenant_id, slug)
    elif catalog_config_changed:
        try:
            result = {"sync": await recalculate_active_prices(storage, tenant_id, slug)}
        except Exception as exc:
            logger.warning("[LLM_CATALOG] tenant_id=%s connection=%s action=reprice type=%s", tenant_id, slug, type(exc).__name__)
            result = {"sync": {"status": "error", "message": "Catalog recalculation failed"}}
    latest = await store.get_connection(tenant_id, slug)
    return {**store.public_connection(latest or updated), **result}


@router.delete("/{slug}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_role("tenant_admin"))])
async def delete_connection(
    tenant_id: str,
    slug: str,
    ctx: TenantContext = Depends(get_tenant_context),
):
    _authorize_tenant(tenant_id, ctx)
    _, store = _store()
    if not await store.delete_connection(tenant_id, slug):
        raise HTTPException(status_code=404, detail="LLM connection not found")
    return None


@router.get("/{slug}/models", dependencies=[Depends(require_role("tenant_admin"))])
async def list_connection_models(
    tenant_id: str,
    slug: str,
    ctx: TenantContext = Depends(get_tenant_context),
):
    _authorize_tenant(tenant_id, ctx)
    _, store = _store()
    connection = await store.get_connection(tenant_id, slug)
    if connection is None:
        raise HTTPException(status_code=404, detail="LLM connection not found")
    return {"connection": store.public_connection(connection), "models": await store.get_active_catalog(tenant_id, slug)}


@router.post("/{slug}/catalog/refresh", dependencies=[Depends(require_role("tenant_admin"))])
async def refresh_connection_catalog(
    tenant_id: str,
    slug: str,
    ctx: TenantContext = Depends(get_tenant_context),
):
    _authorize_tenant(tenant_id, ctx)
    storage, store = _store()
    if await store.get_connection(tenant_id, slug) is None:
        raise HTTPException(status_code=404, detail="LLM connection not found")
    try:
        result = await sync_connection(storage, tenant_id, slug)
    except Exception as exc:
        connection = await store.get_connection(tenant_id, slug)
        if connection is None:
            raise HTTPException(status_code=404, detail="LLM connection not found") from exc
        raise HTTPException(
            status_code=502,
            detail={"code": "catalog_sync_failed", "message": "Catalog synchronization failed", "catalog_status": connection.get("catalog_status")},
        ) from exc
    connection = await store.get_connection(tenant_id, slug)
    if connection is None:
        raise HTTPException(status_code=404, detail="LLM connection not found")
    return {**result, "connection": store.public_connection(connection)}
