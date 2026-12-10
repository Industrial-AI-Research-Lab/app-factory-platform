"""Restore: upsert each document of ``tool_configurations_m0002_backup`` back into
``tool_configurations`` by ``_id``. Agent allow-lists are not reverted and need not be:
an entry naming an enabled copy now names the tool the runtime already mapped it to, and
one naming a disabled copy, which gave the agent no tool, is removed.
"""
from __future__ import annotations

from collections import Counter
from typing import Any, Dict, List

VERSION = 2
NAME = "builtin_tool_tenant_copies_backup_delete"
CHECKSUM_INCLUDES = ()
SYSTEM_TENANT_ID = "__system__"
COLLECTION = "tool_configurations"
BACKUP_COLLECTION = "tool_configurations_m0002_backup"
# Same predicate as MongoStorageBackend._BUILTIN_TOOL_SOURCE_FILTER: MCP Server
# Fork docs share this collection and must survive the cleanup.
_BUILTIN_SOURCE_FILTER = {
    "$or": [
        {"source": {"$exists": False}},
        {"source": {"$ne": "mcp_server"}},
    ],
}


async def _back_up(db, docs: List[Dict[str, Any]]) -> None:
    backup = db[BACKUP_COLLECTION]
    for doc in docs:
        # Upsert: a deferred attempt already copied these, and its retry copies them again.
        await backup.replace_one({"_id": doc["_id"]}, doc, upsert=True)


_REWRITE_CAS_ATTEMPTS = 8


async def _rewrite_one_agent_allow_refs(
    coll,
    agent: Dict[str, Any],
    leftovers: List[Dict[str, Any]],
    disabled_ids: frozenset[str],
) -> bool:
    """CAS on the lists being changed so a concurrent PUT wins."""
    from config.tool_configuration_schema import remap_legacy_builtin_allow_list

    agent_id = agent.get("_id")
    if agent_id is None:
        return False
    current = agent
    for _ in range(_REWRITE_CAS_ATTEMPTS):
        if not isinstance(current, dict):
            return False
        tenant = str(current.get("tenant_id") or "").strip()
        patch: Dict[str, Any] = {}
        filt: Dict[str, Any] = {"_id": agent_id}
        for field in ("allowed_tools", "allowed_mcp_tools"):
            old = current.get(field)
            kept = (
                [v for v in old if str(v or "").strip() not in disabled_ids]
                if isinstance(old, list)
                else old
            )
            new_vals = remap_legacy_builtin_allow_list(
                kept, tenant_id=tenant, docs=leftovers,
            )
            old_list = (
                [str(v).strip() for v in old if str(v or "").strip()]
                if isinstance(old, list)
                else []
            )
            if new_vals == old_list:
                continue
            patch[field] = new_vals
            filt[field] = list(old) if isinstance(old, list) else old
        if not patch:
            return False
        result = await coll.update_one(filt, {"$set": patch})
        if result.matched_count:
            return True
        current = await coll.find_one({"_id": agent_id})
        if current is None:
            return False
    return False


async def _rewrite_agent_builtin_allow_refs(
    db,
    leftovers: List[Dict[str, Any]],
) -> int:
    """Remap before leftover tool docs are deleted so UUID allow-list refs still resolve."""
    # The runtime's tool registry loads only docs whose ``enabled`` is exactly true, so an
    # entry naming any other copy gave the agent no tool. Remapping it would grant one.
    disabled_ids = _leftover_storage_ids(
        [d for d in leftovers if isinstance(d, dict) and d.get("enabled") is not True]
    )
    rewritten = 0
    coll = db["agent_configurations"]
    agents = await coll.find({}).to_list(length=None)
    for agent in agents:
        if await _rewrite_one_agent_allow_refs(coll, agent, leftovers, disabled_ids):
            rewritten += 1
    return rewritten


def _leftover_storage_ids(leftovers: List[Dict[str, Any]]) -> frozenset[str]:
    return frozenset(
        str(d["_id"])
        for d in leftovers
        if isinstance(d, dict) and d.get("_id") is not None and str(d["_id"]).strip()
    )


def _agent_holds_leftover_id(
    agent: Dict[str, Any],
    leftover_ids: frozenset[str],
) -> bool:
    for field in ("allowed_tools", "allowed_mcp_tools"):
        vals = agent.get(field)
        if not isinstance(vals, list):
            continue
        for raw in vals:
            if str(raw or "").strip() in leftover_ids:
                return True
    return False


async def _agents_holding_leftover_ids(
    db,
    leftovers: List[Dict[str, Any]],
) -> List[str]:
    leftover_ids = _leftover_storage_ids(leftovers)
    if not leftover_ids:
        return []
    holding: List[str] = []
    agents = await db["agent_configurations"].find({}).to_list(length=None)
    for agent in agents:
        if not isinstance(agent, dict):
            continue
        if _agent_holds_leftover_id(agent, leftover_ids):
            holding.append(str(agent.get("_id")))
    return holding


def _defer_while_agents_hold(holding: List[str]) -> None:
    from config.migration_registry import MigrationDeferred

    sample = ", ".join(holding[:5])
    more = f" (+{len(holding) - 5} more)" if len(holding) > 5 else ""
    raise MigrationDeferred(
        "leftover builtin copies still referenced by agent allow-lists; "
        f"agents=[{sample}{more}] — not applied, not dirty; "
        "next upgrade retries after remaps settle"
    )


async def _restore_leftover_docs(db, docs: List[Dict[str, Any]]) -> None:
    coll = db[COLLECTION]
    for doc in docs:
        if not isinstance(doc, dict) or "_id" not in doc:
            continue
        await coll.replace_one({"_id": doc["_id"]}, doc, upsert=True)


async def up(ctx) -> Dict[str, Any]:
    cursor = ctx.db[COLLECTION].find(
        {
            "tenant_id": {
                "$exists": True,
                "$nin": [SYSTEM_TENANT_ID, None],
            },
            **_BUILTIN_SOURCE_FILTER,
        },
    )
    docs: List[Dict[str, Any]] = await cursor.to_list(length=None)
    docs = [
        d
        for d in docs
        if isinstance(d, dict) and str(d.get("tenant_id") or "") not in ("", SYSTEM_TENANT_ID)
    ]
    agents_rewritten = await _rewrite_agent_builtin_allow_refs(ctx.db, docs)
    if not docs:
        # A rerun after a crash between the delete and the version being recorded finds no
        # copies left, while the backup that attempt wrote is still there.
        backed_up = await ctx.db[BACKUP_COLLECTION].find_one({}) is not None
        return {
            "deleted": 0,
            "by_tenant": {},
            "backup_collection": BACKUP_COLLECTION if backed_up else None,
            "deleted_ids": [],
            "agents_rewritten": agents_rewritten,
        }

    await _back_up(ctx.db, docs)

    # Bare UUID→wire needs leftover docs. Do not delete the mapping while any
    # agent allow-list still holds a leftover storage id (CAS loss / concurrent PUT).
    holding = await _agents_holding_leftover_ids(ctx.db, docs)
    if holding:
        _defer_while_agents_hold(holding)

    ids = [d["_id"] for d in docs if "_id" in d]
    result = await ctx.db[COLLECTION].delete_many({"_id": {"$in": ids}})

    # TOCTOU: a writer may re-insert leftover UUIDs between the check and delete.
    # Restore the mapping docs and defer so the next upgrade retries cleanly.
    holding_after = await _agents_holding_leftover_ids(ctx.db, docs)
    if holding_after:
        await _restore_leftover_docs(ctx.db, docs)
        _defer_while_agents_hold(holding_after)

    by_tenant = dict(Counter(str(d.get("tenant_id")) for d in docs))
    return {
        "deleted": int(result.deleted_count),
        "by_tenant": by_tenant,
        "backup_collection": BACKUP_COLLECTION,
        "deleted_ids": [str(i) for i in ids],
        "agents_rewritten": agents_rewritten,
    }
