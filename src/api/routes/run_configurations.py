import logging

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pymongo.errors import DuplicateKeyError

from api.auth.middleware import require_auth
from api.auth.tenant_context import TenantContext, get_tenant_context
from api.deps import get_orchestrator, get_storage
from config.configuration_cow import (
    _merge_human_named_override,
    prepare_configuration_cow_update,
)
from config.configuration_resolution import (
    SYSTEM_TENANT_ID,
    configuration_identity_name,
    configuration_recency_key,
    resolve_tenant_config_for_read,
)
from llm.agent_model_params import AgentModelParamsValidationError
from schemas.configuration_schemas import (
    ENTITY_DESCRIPTION_FIELDS,
    RunConfigurationCreate,
    RunConfigurationResponse,
    RunConfigurationUpdate,
    sync_entity_descriptions_for_save,
)

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/configurations/run-configurations",
    tags=["run-configurations"],
    dependencies=[Depends(require_auth)],
)


def _get_store():
    storage = get_storage()
    if not storage:
        raise HTTPException(status_code=500, detail="Storage not initialized")

    store = getattr(storage, "run_config_store", None)
    if not store:
        raise HTTPException(status_code=500, detail="Run configuration store not initialized")

    return store


async def _get_doc_or_404(config_id: str) -> dict:
    store = _get_store()
    doc = await store._get_doc(config_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Run configuration not found")
    return doc


async def _visible_doc_or_404(config_id: str, ctx: TenantContext) -> dict:
    store = _get_store()
    doc = await _get_doc_or_404(config_id)
    if not ctx.is_root and str(doc.get("tenant_id") or "") not in (
        ctx.tenant_id,
        SYSTEM_TENANT_ID,
    ):
        raise HTTPException(status_code=404, detail="Run configuration not found")
    if not ctx.is_root:
        doc = await resolve_tenant_config_for_read(
            doc,
            tenant_id=str(ctx.tenant_id),
            resolve_configuration=store.resolve_configuration,
            identity_from_doc=configuration_identity_name,
        )
    return doc


@router.get("/", response_model=list[RunConfigurationResponse])
async def list_run_configurations(
        ctx: TenantContext = Depends(get_tenant_context),
):
    store = _get_store()
    tid = None if ctx.is_root else ctx.tenant_id
    return await store.list_configs(tid)


@router.get("/{config_id}", response_model=RunConfigurationResponse)
async def get_run_configuration(
        config_id: str,
        ctx: TenantContext = Depends(get_tenant_context),
):
    store = _get_store()
    doc = await _visible_doc_or_404(config_id, ctx)
    return await store._response_for_doc(doc)


@router.post("/", response_model=RunConfigurationResponse, status_code=status.HTTP_201_CREATED)
async def create_run_configuration(
        payload: RunConfigurationCreate,
        ctx: TenantContext = Depends(get_tenant_context),
):
    store = _get_store()
    try:
        return await store.create_config(payload, tenant_id=ctx.tenant_id)
    except AgentModelParamsValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.to_detail()) from exc
    except DuplicateKeyError as exc:
        name = str(payload.name or "").strip()
        raise HTTPException(
            status_code=409,
            detail=(
                f"Run configuration with name '{name}' already exists "
                f"for tenant '{ctx.tenant_id}'"
            ),
        ) from exc
    except ValueError as exc:
        message = str(exc)
        if "already exists" in message:
            raise HTTPException(status_code=409, detail=message) from exc
        raise HTTPException(status_code=422, detail=message) from exc


@router.put("/{config_id}", response_model=RunConfigurationResponse)
async def update_run_configuration(
        config_id: str,
        payload: RunConfigurationUpdate,
        ctx: TenantContext = Depends(get_tenant_context),
):
    store = _get_store()
    existing = await _get_doc_or_404(config_id)
    if not ctx.is_root and str(existing.get("tenant_id") or "") not in (
        ctx.tenant_id,
        SYSTEM_TENANT_ID,
    ):
        raise HTTPException(status_code=404, detail="Run configuration not found")

    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        return await store._response_for_doc(existing)

    writer_tenant = (
        str(existing.get("tenant_id") or ctx.tenant_id)
        if ctx.is_root
        else str(ctx.tenant_id)
    )

    try:
        merged, target_id = await prepare_configuration_cow_update(
            existing,
            tenant_id=writer_tenant,
            updates=updates,
            resolve_configuration=store.resolve_configuration,
            get_configuration=store._get_doc,
            find_by_name=store.find_config_by_name,
            identity_from_doc=configuration_identity_name,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    # Collapse first-CoW races only for tenant writers starting from a system
    # document. Root in-place edit of system must not rematch onto another
    # system row with the same Name; owned rename hits 409 below.
    identity = configuration_identity_name(merged)
    if (
        str(existing.get("tenant_id") or "") == SYSTEM_TENANT_ID
        and writer_tenant != SYSTEM_TENANT_ID
        and identity
        and str(merged.get("tenant_id") or "") == writer_tenant
    ):
        by_name = await store.find_config_by_name(writer_tenant, identity)
        if by_name is not None:
            target_id = str(by_name["_id"])
            if str(merged.get("_id") or "") != target_id:
                merged = _merge_human_named_override(
                    by_name,
                    updates,
                    storage_id=target_id,
                    tenant_id=writer_tenant,
                    fallback_name=identity,
                    merge_nested=False,
                )

    prior_doc = existing
    if str(target_id) != str(existing.get("_id") or ""):
        prior_override = await store._get_doc(str(target_id))
        if prior_override is not None:
            prior_doc = prior_override

    if ENTITY_DESCRIPTION_FIELDS & updates.keys():
        sync_entity_descriptions_for_save(
            merged,
            touched=ENTITY_DESCRIPTION_FIELDS & frozenset(updates.keys()),
            prior=prior_doc,
        )

    rename = str(merged.get("name") or "").strip()
    prior_identity = configuration_identity_name(prior_doc) or ""
    # Same-Name twins must not 409 an in-place PUT: newest-wins find would
    # differ from target_id even when the caller is not renaming.
    if (
        rename
        and rename != prior_identity
        and str(merged.get("tenant_id") or "") == writer_tenant
    ):
        conflict = await store.find_config_by_name(writer_tenant, rename)
        if conflict is not None and str(conflict.get("_id")) != str(target_id):
            raise HTTPException(
                status_code=409,
                detail=(
                    f"Run configuration with name '{rename}' already exists "
                    f"for tenant '{writer_tenant}'"
                ),
            )

    try:
        return await store.save_config_document(merged, request_updates=updates)
    except AgentModelParamsValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.to_detail()) from exc
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=409,
            detail=(
                f"Run configuration with name '{identity or rename}' already exists "
                f"for tenant '{writer_tenant}'"
            ),
        ) from exc


@router.delete("/{config_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_run_configuration(
        config_id: str,
        ctx: TenantContext = Depends(get_tenant_context),
):
    store = _get_store()
    existing = await _get_doc_or_404(config_id)
    if not ctx.is_root and str(existing.get("tenant_id") or "") not in (
        ctx.tenant_id,
        SYSTEM_TENANT_ID,
    ):
        raise HTTPException(status_code=404, detail="Run configuration not found")

    effective = existing
    if not ctx.is_root:
        effective = await resolve_tenant_config_for_read(
            existing,
            tenant_id=str(ctx.tenant_id),
            resolve_configuration=store.resolve_configuration,
            identity_from_doc=configuration_identity_name,
        )
        if str(effective.get("tenant_id") or "") == SYSTEM_TENANT_ID:
            raise HTTPException(
                status_code=403,
                detail="Cannot modify configuration from another tenant",
            )

    if not ctx.is_root and str(effective.get("tenant_id") or "") != ctx.tenant_id:
        raise HTTPException(
            status_code=403,
            detail="Cannot modify configuration from another tenant",
        )

    effective_id = str(effective.get("_id") or config_id)
    identity = configuration_identity_name(effective) or ""
    owner = str(effective.get("tenant_id") or "").strip()
    system_twin = None
    if identity and owner and owner != SYSTEM_TENANT_ID:
        system_twin = await store.find_config_by_name(SYSTEM_TENANT_ID, identity)

    if owner and owner != SYSTEM_TENANT_ID and identity:
        # Reassign while override docs still exist so concurrent loads resolve
        # the UUID (and rematch by name); only then delete by (tenant_id, name).
        override_ids = await store.list_tenant_override_ids_by_name(
            tenant_id=owner,
            name=identity,
        )
        listed_by_name = bool(override_ids)
        if not override_ids:
            # Legacy padded Name or empty list after strip: still remove this row.
            override_ids = [effective_id]

        twin_id = (
            str(system_twin.get("_id") or "") if system_twin is not None else ""
        )
        # Twin present → retarget onto system template. Standalone → clear pin
        # so recover/load does not keep a dead UUID that resolves to {}.
        orch = get_orchestrator()
        memory_rewritten = 0
        if orch is not None and hasattr(orch, "reassign_active_run_config_ids"):
            # Memory first (sync): any in-flight _sync_project_to_db must not
            # rewrite Mongo with the override UUID after we reassign.
            memory_rewritten = orch.reassign_active_run_config_ids(
                from_ids=override_ids,
                to_run_config_id=twin_id or None,
                tenant_id=owner or None,
            )
        storage = get_storage()
        reassign = getattr(storage, "reassign_project_run_config_ids", None)
        total_rewritten = 0
        if callable(reassign):
            for override_id in override_ids:
                if twin_id and override_id == twin_id:
                    continue
                total_rewritten += await reassign(
                    from_run_config_id=override_id,
                    to_run_config_id=twin_id or None,
                    tenant_id=owner or None,
                )
            # Second pass: heal a sync that raced between memory and first write.
            for override_id in override_ids:
                if twin_id and override_id == twin_id:
                    continue
                total_rewritten += await reassign(
                    from_run_config_id=override_id,
                    to_run_config_id=twin_id or None,
                    tenant_id=owner or None,
                )
        logger.info(
            "[RUN_CONFIG] override_ids=%s system_twin=%s "
            "tenant_id=%s projects_reassigned=%s active_reassigned=%s — "
            "%s before delete",
            override_ids,
            twin_id or None,
            owner,
            total_rewritten,
            memory_rewritten,
            "restored system ref" if twin_id else "cleared run_config pin",
        )

        if listed_by_name:
            deleted_count = await store.delete_tenant_overrides_by_name(
                tenant_id=owner,
                name=identity,
            )
            if deleted_count <= 0:
                raise HTTPException(
                    status_code=500,
                    detail="Failed to delete run configuration",
                )
        else:
            deleted = await store.delete_config(effective_id)
            if not deleted:
                raise HTTPException(
                    status_code=500,
                    detail="Failed to delete run configuration",
                )
        # Sync can write the override UUID back while the doc is still alive
        # (standalone clear + refuse-empty). Clear again now that it is gone.
        if orch is not None and hasattr(orch, "reassign_active_run_config_ids"):
            memory_rewritten += orch.reassign_active_run_config_ids(
                from_ids=override_ids,
                to_run_config_id=twin_id or None,
                tenant_id=owner or None,
            )
        if callable(reassign):
            for override_id in override_ids:
                if twin_id and override_id == twin_id:
                    continue
                total_rewritten += await reassign(
                    from_run_config_id=override_id,
                    to_run_config_id=twin_id or None,
                    tenant_id=owner or None,
                )
    else:
        # Root deleting a system template: projects pin the system id and rematch
        # by Name — retarget them onto live overrides before the Name key vanishes.
        # Tenants without an override need clear the same way standalone DELETE does
        # (pre-delete + post-delete: sync can resurrect the UUID while the doc lives).
        orch = None
        reassign = None
        newest_by_tenant: dict[str, dict] = {}
        overrides: list = []
        if owner == SYSTEM_TENANT_ID and identity:
            overrides = await store.list_overrides_by_name(identity)
            orch = get_orchestrator()
            storage = get_storage()
            reassign = getattr(storage, "reassign_project_run_config_ids", None)
            total_rewritten = 0
            memory_rewritten = 0
            # One canonical (newest) override per tenant — unordered find must
            # not leave pins on a losing twin.
            for override in overrides:
                override_id = str(override.get("_id") or "")
                override_tenant = str(override.get("tenant_id") or "").strip()
                if not override_id or not override_tenant:
                    continue
                prior = newest_by_tenant.get(override_tenant)
                if prior is None or configuration_recency_key(
                    override
                ) > configuration_recency_key(prior):
                    newest_by_tenant[override_tenant] = override
            for override_tenant, override in newest_by_tenant.items():
                override_id = str(override.get("_id") or "")
                if orch is not None and hasattr(
                    orch, "reassign_active_run_config_ids"
                ):
                    memory_rewritten += orch.reassign_active_run_config_ids(
                        from_ids=[effective_id],
                        to_run_config_id=override_id,
                        tenant_id=override_tenant,
                    )
                if callable(reassign):
                    total_rewritten += await reassign(
                        from_run_config_id=effective_id,
                        to_run_config_id=override_id,
                        tenant_id=override_tenant,
                    )
                    total_rewritten += await reassign(
                        from_run_config_id=effective_id,
                        to_run_config_id=override_id,
                        tenant_id=override_tenant,
                    )
            # Clear remaining pins (no override for that tenant, or no overrides at all).
            # Retargeted projects already point at override ids, so from=system is a no-op for them.
            if orch is not None and hasattr(orch, "reassign_active_run_config_ids"):
                memory_rewritten += orch.reassign_active_run_config_ids(
                    from_ids=[effective_id],
                    to_run_config_id=None,
                    tenant_id=None,
                )
            if callable(reassign):
                total_rewritten += await reassign(
                    from_run_config_id=effective_id,
                    to_run_config_id=None,
                    tenant_id=None,
                )
                total_rewritten += await reassign(
                    from_run_config_id=effective_id,
                    to_run_config_id=None,
                    tenant_id=None,
                )
            logger.info(
                "[RUN_CONFIG] deleted_system=%s name=%s "
                "overrides=%s projects_reassigned=%s active_reassigned=%s — "
                "retargeted or cleared pins before system delete",
                effective_id,
                identity,
                [str(o.get("_id")) for o in overrides],
                total_rewritten,
                memory_rewritten,
            )

        deleted = await store.delete_config(effective_id)
        if not deleted:
            raise HTTPException(
                status_code=500,
                detail="Failed to delete run configuration",
            )

        # Sync can write the system UUID back while the doc is still alive.
        # Clear/retarget again now that it is gone (same as standalone DELETE).
        if owner == SYSTEM_TENANT_ID and identity:
            if orch is not None and hasattr(orch, "reassign_active_run_config_ids"):
                for override_tenant, override in newest_by_tenant.items():
                    override_id = str(override.get("_id") or "")
                    orch.reassign_active_run_config_ids(
                        from_ids=[effective_id],
                        to_run_config_id=override_id,
                        tenant_id=override_tenant,
                    )
                orch.reassign_active_run_config_ids(
                    from_ids=[effective_id],
                    to_run_config_id=None,
                    tenant_id=None,
                )
            if callable(reassign):
                for override_tenant, override in newest_by_tenant.items():
                    override_id = str(override.get("_id") or "")
                    await reassign(
                        from_run_config_id=effective_id,
                        to_run_config_id=override_id,
                        tenant_id=override_tenant,
                    )
                await reassign(
                    from_run_config_id=effective_id,
                    to_run_config_id=None,
                    tenant_id=None,
                )

    return Response(status_code=status.HTTP_204_NO_CONTENT)
