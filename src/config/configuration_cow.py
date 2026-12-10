"""Copy-on-write helpers for tenant configuration overrides."""

from __future__ import annotations

from typing import Any, Callable, Awaitable

from config.configuration_resolution import (
    SYSTEM_TENANT_ID,
    ResolvedConfiguration,
    agent_wire_name_from_doc,
    normalize_configuration_identity,
    resolve_configuration_storage_id_for_upsert,
)

ResolveConfigurationFn = Callable[[str, str], Awaitable[ResolvedConfiguration | None]]
GetConfigurationFn = Callable[[str], Awaitable[dict[str, Any] | None]]
FindByNameFn = Callable[[str, str], Awaitable[dict[str, Any] | None]]
IdentityFromDocFn = Callable[[dict[str, Any]], str | None]

_NESTED_OVERRIDE_KEYS = frozenset(
    {"models", "agent_configs", "plugins", "metadata"}
)
# agent_configs stays snapshot-replace so UI Remove-agent drops keys; maps that
# subsystem scripts often patch one key at a time deep-merge like POST same-name.
_NESTED_SNAPSHOT_REPLACE_KEYS = frozenset({"agent_configs"})


def deep_merge_mapping(
    base: dict[str, Any] | None,
    overlay: dict[str, Any],
) -> dict[str, Any]:
    # Skip None so optional dump defaults do not wipe twin / system fields.
    merged = dict(base or {})
    for key, value in overlay.items():
        if value is None:
            continue
        if isinstance(value, dict) and isinstance(merged.get(key), dict):
            merged[key] = deep_merge_mapping(merged[key], value)
        elif isinstance(value, dict):
            cleaned = {k: v for k, v in value.items() if v is not None}
            if cleaned:
                merged[key] = cleaned
        else:
            merged[key] = value
    return merged


def _apply_nested_configuration_updates(
    base: dict[str, Any],
    updates: dict[str, Any],
    *,
    merge_nested: bool = False,
) -> dict[str, Any]:
    # merge_nested=True: rare full overlay merge for every nested map.
    # merge_nested=False: agent_configs is a UI full snapshot (replace, incl. {});
    # models/plugins/metadata deep-merge so a partial PUT {"models": {"default": x}}
    # matches POST same-name and does not wipe intent_classifier / …
    clean_updates: dict[str, Any] = {}
    for key, value in updates.items():
        if key in _NESTED_OVERRIDE_KEYS:
            if value is None:
                continue
            replace = (not merge_nested) and key in _NESTED_SNAPSHOT_REPLACE_KEYS
            if replace:
                clean_updates[key] = value
                continue
            if not value:
                continue
            if isinstance(value, dict):
                prior = base.get(key) if isinstance(base.get(key), dict) else {}
                clean_updates[key] = deep_merge_mapping(prior, value)
            else:
                clean_updates[key] = value
            continue
        clean_updates[key] = value
    return {**base, **clean_updates}


def _merge_human_named_override(
    base: dict[str, Any],
    updates: dict[str, Any],
    *,
    storage_id: str,
    tenant_id: str,
    fallback_name: str,
    merge_nested: bool = False,
) -> dict[str, Any]:
    # Keep the system name unchanged so existing project IDs still resolve this override.
    requested = str(updates.get("name") or "").strip()
    if requested and requested != fallback_name:
        raise ValueError(
            "Cannot rename an inherited run configuration on copy-on-write; "
            f"name must stay {fallback_name!r} (use Clone/+ New for a different name)"
        )
    merged = _apply_nested_configuration_updates(
        base,
        updates,
        merge_nested=merge_nested,
    )
    merged["_id"] = storage_id
    merged["tenant_id"] = tenant_id
    merged["name"] = fallback_name
    return merged


async def prepare_configuration_cow_update(
    existing: dict[str, Any],
    *,
    tenant_id: str,
    updates: dict[str, Any],
    resolve_configuration: ResolveConfigurationFn,
    get_configuration: GetConfigurationFn | None = None,
    find_by_name: FindByNameFn | None = None,
    identity_from_doc: IdentityFromDocFn | None = None,
) -> tuple[dict[str, Any], str]:
    """Build the document to persist for a tenant configuration update.

    When ``existing`` belongs to ``__system__``, creates or updates a tenant
    override without mutating the system source.

    Returns ``(merged_document, storage_id)``.
    """
    owner = str(existing.get("tenant_id") or "").strip()
    requester = str(tenant_id or "").strip()
    if not requester:
        raise ValueError("tenant_id is required for configuration update")

    if owner == requester:
        if identity_from_doc is not None and "name" in updates:
            current_name = identity_from_doc(existing) or ""
            requested = str(updates.get("name") or "").strip()
            if not requested:
                raise ValueError("Run configuration name cannot be empty")
            if current_name and requested != current_name:
                if owner == SYSTEM_TENANT_ID:
                    raise ValueError(
                        "Cannot rename a system run configuration identity; "
                        f"name must stay {current_name!r} "
                        "(use Clone/+ New for a different name)"
                    )
                if find_by_name is not None:
                    system_twin = await find_by_name(SYSTEM_TENANT_ID, current_name)
                    if system_twin is not None:
                        raise ValueError(
                            "Cannot rename a run configuration that overrides "
                            "a system template; "
                            f"name must stay {current_name!r} "
                            "(use Clone/+ New for a different name)"
                        )
                    # Entering a system Name via rename would hijack every project
                    # that stores the system id and rematches by Name.
                    target_system = await find_by_name(SYSTEM_TENANT_ID, requested)
                    if target_system is not None:
                        raise ValueError(
                            "Cannot rename onto a system run configuration identity; "
                            f"{requested!r} is reserved for the system template "
                            "(Save on the inherited config or POST same-name to "
                            "create an override)"
                        )
            # Persist the stripped Name so lock and resolve/list agree.
            updates = {**updates, "name": requested}
        # Same-Name twins: write the newest row so a PUT on a losing UUID cannot
        # bump updated_at and silently roll back effective approval_mode/models.
        # System/root in-place keeps the selected id (do not retarget across
        # system Name twins).
        target = existing
        if (
            find_by_name is not None
            and identity_from_doc is not None
            and owner != SYSTEM_TENANT_ID
        ):
            identity = identity_from_doc(existing) or ""
            if identity:
                newest = await find_by_name(requester, identity)
                if newest is not None:
                    target = newest
        merged = _apply_nested_configuration_updates(target, updates)
        return merged, str(target["_id"])

    if owner != SYSTEM_TENANT_ID:
        raise PermissionError("Cannot modify configuration from another tenant")

    human_named = identity_from_doc is not None
    if human_named:
        wire_name = identity_from_doc(existing)
    else:
        wire_name = agent_wire_name_from_doc(existing, runtime_tenant_id=requester)
    if not wire_name:
        raise ValueError("Inherited configuration is missing wire identity")

    resolved = await resolve_configuration(requester, wire_name)
    if resolved is not None and not resolved.inherited:
        override = resolved.document
        if human_named:
            merged = _merge_human_named_override(
                override,
                updates,
                storage_id=str(override["_id"]),
                tenant_id=requester,
                fallback_name=wire_name,
            )
        else:
            merged = {**override, **updates}
        return merged, str(override["_id"])

    _ = get_configuration
    existing_by_name = (
        await find_by_name(requester, wire_name) if find_by_name is not None else None
    )
    if existing_by_name is not None and existing_by_name.get("enabled") is False:
        storage_id = str(existing_by_name["_id"])
        if human_named:
            merged = _merge_human_named_override(
                existing_by_name,
                updates,
                storage_id=storage_id,
                tenant_id=requester,
                fallback_name=wire_name,
            )
        else:
            merged = normalize_configuration_identity(
                {
                    **existing_by_name,
                    **updates,
                    "_id": storage_id,
                    "tenant_id": requester,
                },
                wire_id=wire_name,
            )
        if "enabled" not in updates:
            merged["enabled"] = False
        return merged, storage_id

    storage_id = resolve_configuration_storage_id_for_upsert(
        tenant_id=requester,
        wire_name=wire_name,
        existing_by_name=existing_by_name,
    )
    base = {
        key: value
        for key, value in existing.items()
        if key not in {"created_at", "created_by", "updated_at", "updated_by"}
    }
    if human_named:
        merged = _merge_human_named_override(
            base,
            updates,
            storage_id=storage_id,
            tenant_id=requester,
            fallback_name=wire_name,
            merge_nested=False,
        )
    else:
        merged = normalize_configuration_identity(
            {
                **base,
                **updates,
                "_id": storage_id,
                "tenant_id": requester,
            },
            wire_id=wire_name,
        )
    return merged, storage_id
