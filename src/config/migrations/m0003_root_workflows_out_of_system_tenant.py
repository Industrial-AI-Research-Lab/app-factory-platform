"""Moves three workflows root built for its own tests out of ``__system__``, where every
tenant saw them, into ``__root__``. Only ``tenant_id`` changes: the same ``_id`` keeps root's
projects on them resolving, and ``updated_at`` stays so the move does not read as an edit.
"""
from __future__ import annotations

from typing import Any, Dict, List, Tuple

VERSION = 3
NAME = "root_workflows_out_of_system_tenant"
CHECKSUM_INCLUDES = ()
COLLECTION = "workflow_definitions"
SYSTEM_TENANT_ID = "__system__"
ROOT_TENANT_ID = "__root__"
ROOT_WORKFLOW_NAMES = (
    "hitltest_uo2a",
    "test_deploy_coscientist_a2a",
    "urban_master_planer_903c_artifact_guard_v1",
)


async def _move(db, *, source: str, target: str) -> Tuple[List[str], List[str], List[str]]:
    collection = db[COLLECTION]
    docs = await collection.find(
        {"tenant_id": {"$in": [source, target]}, "name": {"$in": list(ROOT_WORKFLOW_NAMES)}},
    ).to_list(length=None)
    found: Dict[tuple, List[Dict[str, Any]]] = {}
    for doc in docs:
        found.setdefault((doc["tenant_id"], doc["name"]), []).append(doc)

    to_move: List[Dict[str, Any]] = []
    already: List[str] = []
    missing: List[str] = []
    problems: List[str] = []
    for name in ROOT_WORKFLOW_NAMES:
        at_source = found.get((source, name), [])
        at_target = found.get((target, name), [])
        if len(at_source) > 1:
            problems.append(f"'{name}' has {len(at_source)} documents in {source}")
        elif at_source and at_target:
            problems.append(f"'{name}' already names another document in {target}")
        elif at_source:
            to_move.append(at_source[0])
        elif at_target:
            already.append(name)
        else:
            missing.append(name)
    if problems:
        raise RuntimeError("; ".join(problems) + " — nothing moved")

    moved: List[str] = []
    for doc in to_move:
        result = await collection.update_one(
            {"_id": doc["_id"], "tenant_id": source}, {"$set": {"tenant_id": target}},
        )
        (moved if result.matched_count else missing).append(doc["name"])
    return moved, already, missing


async def up(ctx) -> Dict[str, List[str]]:
    moved, already, missing = await _move(ctx.db, source=SYSTEM_TENANT_ID, target=ROOT_TENANT_ID)
    return {"moved": moved, "already_in_root": already, "missing": missing}


async def down(ctx) -> Dict[str, List[str]]:
    moved, already, missing = await _move(ctx.db, source=ROOT_TENANT_ID, target=SYSTEM_TENANT_ID)
    return {"moved": moved, "already_in_system": already, "missing": missing}
