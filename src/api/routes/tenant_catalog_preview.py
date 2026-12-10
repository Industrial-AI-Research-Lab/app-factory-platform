import logging
from typing import Any

from fastapi import APIRouter, Body, Depends, HTTPException
from pydantic import ValidationError

from api import deps
from api.auth.middleware import require_role
from llm.bifrost_endpoint import connection_catalog_source
from llm.catalog_sync import fetch_connection_catalog
from llm.model_catalog import normalize_model
from llm.tenant_endpoint_policy import TenantEndpointError, validate_tenant_endpoint_url
from schemas.tenant_catalog_preview import TenantCatalogPreview
from schemas.tenant_llm_connections import base_url_requirement_message

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/tenants", tags=["tenants"])


@router.post("/llm-catalog-preview", dependencies=[Depends(require_role("root"))])
async def preview_catalog(body: Any = Body(...)):
    try:
        request = TenantCatalogPreview.model_validate(body)
    except ValidationError as exc:
        raise HTTPException(422, "Invalid catalog preview configuration") from exc
    identity = (request.tenant_id, request.slug, request.version)
    if any(item is not None for item in identity) and not all(
        item is not None for item in identity
    ):
        raise HTTPException(
            422, "tenant_id, slug and version must be supplied together"
        )
    storage = deps.get_storage()
    if storage is None:
        raise HTTPException(503, "LLM connection storage is unavailable")
    connection = {}
    if request.tenant_id is not None:
        store = getattr(storage, "tenant_llm_connection_store", None)
        if store is None:
            raise HTTPException(503, "LLM connection storage is unavailable")
        connection = await store.get_connection(request.tenant_id, request.slug)
        if connection is None:
            raise HTTPException(404, "LLM connection not found")
        if connection.get("version", 1) != request.version:
            raise HTTPException(
                409,
                {
                    "code": "stale_version",
                    "message": "Connection changed; reload before previewing",
                },
            )
    connection = dict(connection)
    if "base_url" in request.model_fields_set or connection.get("type") != request.type:
        connection["system_env_endpoint"] = False
        connection["base_url"] = request.base_url
    connection.update(request.model_dump(exclude_unset=True, exclude={"version"}))
    connection.update(
        tenant_id=request.tenant_id or "__preview__", slug=request.slug or "preview"
    )
    if request.tenant_id is None and not connection.get("api_key"):
        raise HTTPException(422, "api_key is required for a new connection")
    requirement = base_url_requirement_message(request.type)
    if (
        requirement
        and not connection.get("base_url")
        and not connection.get("system_env_endpoint")
    ):
        raise HTTPException(422, requirement)
    if "base_url" in request.model_fields_set:
        try:
            await validate_tenant_endpoint_url(request.base_url)
        except TenantEndpointError as exc:
            raise HTTPException(422, "Invalid catalog endpoint") from exc
    try:
        rows = await fetch_connection_catalog(storage, connection)
    except Exception as exc:
        logger.warning(
            "[LLM_CATALOG] action=preview provider=%s status=error type=%s",
            request.type,
            type(exc).__name__,
        )
        raise HTTPException(
            502, {"code": "catalog_preview_failed", "message": "Catalog preview failed"}
        ) from exc
    models = []
    for row in rows:
        model_id = row.get("canonical_model_id") or row["native_model_id"]
        supported = [
            name for name, value in row["capabilities"].items() if value is True
        ]
        models.append(
            normalize_model(
                {
                    **row,
                    "id": model_id,
                    "name": row.get("name") or model_id,
                    "provider": model_id.split("/", 1)[0]
                    if "/" in model_id
                    else request.type,
                    "connection_slug": request.slug,
                    "supported_parameters": supported,
                    "is_reasoning": row["capabilities"].get("reasoning"),
                }
            )
        )
    logger.info(
        "[LLM_CATALOG] action=preview provider=%s model_count=%d",
        request.type,
        len(models),
    )
    return {"models": models, "source": connection_catalog_source(connection)}
