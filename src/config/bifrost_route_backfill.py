from __future__ import annotations

from copy import deepcopy
from dataclasses import replace
import os
import logging

from llm.legacy_model_routes import pin_model, bind_legacy_model_routes as bind_legacy_model_routes

logger = logging.getLogger(__name__)

MODEL_FIELDS = {
    "model",
    "model_id",
    "model_override",
    "default_model",
    "evaluation_model",
    "summary_model",
}
NESTED_FIELDS = {
    "agent_configs",
    "run_config",
    "shared_context",
    "context_state",
    "project_configuration",
    "agents",
    "configuration",
    "compaction",
    "checkpoint",
    "inputs",
    "context",
    "runtime",
}
BACKUP_KEY = "bifrost_legacy_model_values"


def pin_document(document, provider, rows, *, known_providers=(), legacy_routes=None):
    from llm.selected_model_routes import selected_route_document

    document = selected_route_document(document)
    doc = deepcopy(document)
    backups = deepcopy((doc.get("metadata") or {}).get(BACKUP_KEY, []))

    from llm.selected_model_routes import model_paths

    for path, value in model_paths(doc):
        pinned = pin_model(
            value,
            provider,
            rows,
            known_providers=known_providers,
            legacy_routes=legacy_routes,
        )
        if pinned != value:
            node = doc
            for key in path[:-1]:
                node = node[int(key)] if isinstance(node, list) else node[key]
            node[path[-1]] = pinned
            backups.append({"path": list(path), "original": value, "route": pinned})
    if backups:
        doc["metadata"] = {**(doc.get("metadata") or {}), BACKUP_KEY: backups}
    return doc


def restore_inherited_models(document):
    doc = deepcopy(document)
    for binding in (doc.get("metadata") or {}).get(BACKUP_KEY, []):
        node = doc
        path = binding["path"]
        try:
            for part in path[:-1]:
                node = node[int(part)] if isinstance(node, list) else node[part]
            if node.get(path[-1]) == binding["route"]:
                node[path[-1]] = binding["original"]
        except (KeyError, IndexError, TypeError, AttributeError):
            continue
    return doc


async def has_own_connection(db, tenant):
    if tenant in {None, "__system__"}:
        return False
    if await db.tenant_llm_connections.find_one({"tenant_id": tenant, "enabled": True}):
        return True
    settings = await db.tenant_settings.find_one({"_id": tenant}) or {}
    provider = settings.get("llm_provider")
    return bool(
        settings.get("openai_api_key")
        if provider == "openai"
        else settings.get("bifrost_vk")
        if provider == "bifrost"
        else False
    )


async def inherited_document(storage, document, tenant):
    if (
        document
        and document.get("tenant_id") == "__system__"
        and (document.get("metadata") or {}).get(BACKUP_KEY)
        and await has_own_connection(storage.db, tenant)
    ):
        return restore_inherited_models(document)
    from llm.selected_model_routes import read_system_model_routes

    return await read_system_model_routes(storage, document, tenant)


async def inherited_configuration(storage, resolved, tenant):
    if resolved is None:
        return None
    doc = await inherited_document(storage, resolved.document, tenant)
    return replace(resolved, document=doc)


def preserve_seed_routes(desired, existing):
    doc = deepcopy(desired)
    metadata = {
        **deepcopy((existing or {}).get("metadata") or {}),
        **(doc.get("metadata") or {}),
    }
    if metadata:
        doc["metadata"] = metadata
    if os.getenv("USE_BIFROST", "false").strip().lower() == "true" and not (
        (existing or {}).get("metadata") or {}
    ).get(BACKUP_KEY):
        return pin_document(doc, os.getenv("BIFROST_PROVIDER", "openrouter"), [])
    bindings = ((existing or {}).get("metadata") or {}).get(BACKUP_KEY, [])
    for binding in bindings:
        node = doc
        try:
            for part in binding["path"][:-1]:
                node = node[int(part)] if isinstance(node, list) else node[part]
            key = binding["path"][-1]
            if node.get(key) == binding["original"]:
                node[key] = binding["route"]
        except (KeyError, IndexError, TypeError, AttributeError):
            continue
    if bindings:
        doc.setdefault("metadata", {})[BACKUP_KEY] = deepcopy(bindings)
    return doc


async def apply(db):
    if os.getenv("USE_BIFROST", "false").strip().lower() != "true":
        return {"status": "not_bifrost"}
    status = await db.system_info.find_one({"_id": "llm_system_catalog"}) or {}
    provider = (
        status.get("legacy_routing_provider")
        or (status.get("catalog_source") or {}).get("routing_provider")
        or os.getenv("BIFROST_PROVIDER", "openrouter")
    )
    if not provider:
        raise ValueError("The previous Bifrost provider is unknown")
    await db.system_info.update_one(
        {"_id": "llm_system_catalog"},
        {"$setOnInsert": {"legacy_routing_provider": provider}},
        upsert=True,
    )
    await db.system_info.update_one(
        {"_id": "llm_system_catalog", "legacy_routing_provider": {"$in": [None, ""]}},
        {"$set": {"legacy_routing_provider": provider}},
    )
    saved_status = await db.system_info.find_one({"_id": "llm_system_catalog"})
    if saved_status.get("legacy_routing_provider") != provider:
        raise RuntimeError("The previous Bifrost provider changed during migration")
    rows = await db.tenant_llm_model_catalog.find(
        {
            "tenant_id": "__system__",
            "connection_slug": "system",
            "generation": status.get("active_catalog_generation"),
        }
    ).to_list(length=None)
    changed = 0
    for name in (
        "agent_configurations",
        "run_configurations",
        "projects",
        "project_configurations",
        "snapshots",
        "runs",
        "tenant_settings",
        "system_info",
    ):
        collection = db[name]
        query = {"_id": "default_model"} if name == "system_info" else {}
        async for doc in collection.find(query):
            changed += await _pin_saved_document(
                db,
                name,
                doc,
                provider,
                rows,
                saved_status,
            )
    return {"pinned_documents": changed, "provider": provider}


async def _pin_saved_document(db, name, doc, provider, rows, status):
    collection = db[name]
    for attempt in range(3):
        tenant = doc.get("tenant_id") or (
            doc.get("_id") if name == "tenant_settings" else "__system__"
        )
        identity = doc.get("llm_connection_identity") or {}
        if name in {"snapshots", "runs"}:
            project = await db.projects.find_one({"project_id": doc.get("project_id")})
            if not project:
                return 0
            tenant = project.get("tenant_id") or "__system__"
            identity = project.get("llm_connection_identity") or {}
        if identity.get("slug") not in {None, "system"} or (
            identity.get("slug") != "system" and await has_own_connection(db, tenant)
        ):
            selection = doc.get("assistant_model")
            if (
                not isinstance(selection, dict)
                or selection.get("connection_slug") != "system"
            ):
                return 0
            source = {"assistant_model": selection, "metadata": doc.get("metadata")}
        else:
            source = doc
        pinned = {
            **doc,
            **pin_document(
                source,
                provider,
                rows,
                known_providers=status.get("known_routing_providers") or [],
                legacy_routes=status.get("legacy_model_routes"),
            ),
        }
        if pinned == doc:
            return 0
        changes = {key: value for key, value in pinned.items() if value != doc.get(key)}
        predicate = {
            "_id": doc["_id"],
            **{key: doc[key] if key in doc else {"$exists": False} for key in changes},
        }
        result = await collection.update_one(predicate, {"$set": changes})
        if result.matched_count:
            return result.modified_count
        logger.warning(
            "[BIFROST_MIGRATE] collection=%s document=%s attempt=%s — concurrent edit, reloading",
            name,
            doc["_id"],
            attempt + 1,
        )
        doc = await collection.find_one({"_id": doc["_id"]})
        if doc is None:
            return 0
    raise RuntimeError(f"Concurrent model edits in {name}; retry route migration")
