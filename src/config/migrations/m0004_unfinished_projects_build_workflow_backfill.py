"""Projects launched without a workflow ran a built-in graph that no longer exists. An
unfinished one gets the ``_id`` of the ``default_build`` its tenant resolves by name, its
own copy before ``__system__``'s, so it can still resume. One whose tenant resolves none is
left as it is and fails when next opened or resumed: deferring would hold back every later
version, and nothing creates a ``default_build`` any more.
"""
from __future__ import annotations

from collections import Counter
from functools import partial
from typing import Any, Dict, List, Optional

from config.configuration_resolution import (
    SYSTEM_TENANT_ID,
    resolve_by_tenant_and_name,
    resolve_tenant_config_for_read,
)
from storage.project_finish import TERMINAL_PROJECT_STATUSES

VERSION = 4
NAME = "unfinished_projects_build_workflow_backfill"
CHECKSUM_INCLUDES = ()
BUILD_WORKFLOW = "default_build"
# Lets down undo only what up wrote: a project launched later can hold the same _id.
BACKFILL_MARKER = "workflow_id_backfill"
_UNFINISHED_WITHOUT_WORKFLOW = {
    "workflow_id": {"$in": [None, ""]},
    "status": {"$nin": sorted(TERMINAL_PROJECT_STATUSES)},
}


async def _build_workflow_id(workflows, tenant_id: str) -> Optional[Any]:
    # The lookup the engine does through resolve_project_workflow, on the raw collection:
    # an _id equal to the name first, then by name, then the tenant's own override.
    doc = await workflows.find_one({"_id": BUILD_WORKFLOW})
    if doc is None and tenant_id:
        resolved = await resolve_by_tenant_and_name(workflows, tenant_id, BUILD_WORKFLOW)
        doc = resolved.document if resolved else await workflows.find_one(
            {"tenant_id": tenant_id, "name": BUILD_WORKFLOW},
        )
    elif doc is None:
        doc = await workflows.find_one({"tenant_id": SYSTEM_TENANT_ID, "name": BUILD_WORKFLOW})
    if doc is not None and tenant_id:
        doc = await resolve_tenant_config_for_read(
            doc,
            tenant_id=tenant_id,
            resolve_configuration=partial(resolve_by_tenant_and_name, workflows),
        )
    return None if doc is None else doc["_id"]


def _warn_unmappable(logger, project_ids: List[str]) -> None:
    sample = ", ".join(project_ids[:5])
    more = f" (+{len(project_ids) - 5} more)" if len(project_ids) > 5 else ""
    logger.warning(
        "[MIGRATE] no '%s' workflow resolves for %d unfinished project(s): [%s%s] — left without a "
        "workflow; each fails the next time it is opened or resumed",
        BUILD_WORKFLOW, len(project_ids), sample, more,
    )


async def up(ctx) -> Dict[str, Any]:
    projects = ctx.db["projects"]
    workflows = ctx.db["workflow_definitions"]
    pending = await projects.find(
        _UNFINISHED_WITHOUT_WORKFLOW, {"project_id": 1, "tenant_id": 1, "workflow_id": 1},
    ).to_list(length=None)
    build_by_tenant: Dict[str, Any] = {}
    written: Counter = Counter()
    unmappable: List[str] = []
    for doc in pending:
        tenant_id = str(doc.get("tenant_id") or "").strip()
        if tenant_id not in build_by_tenant:
            build_by_tenant[tenant_id] = await _build_workflow_id(workflows, tenant_id)
        workflow_id = build_by_tenant[tenant_id]
        if workflow_id is None:
            unmappable.append(str(doc.get("project_id") or doc["_id"]))
            continue
        marker: Dict[str, Any] = {"written": workflow_id}
        if "workflow_id" in doc:
            marker["previous"] = doc["workflow_id"]
        result = await projects.update_one(
            {"_id": doc["_id"], **_UNFINISHED_WITHOUT_WORKFLOW},
            {"$set": {"workflow_id": workflow_id, BACKFILL_MARKER: marker}},
        )
        written[str(workflow_id)] += result.modified_count
    if unmappable:
        _warn_unmappable(ctx.logger, unmappable)
    return {
        "backfilled": sum(written.values()),
        "by_workflow": dict(written),
        "without_workflow": len(unmappable),
    }


async def down(ctx) -> Dict[str, int]:
    projects = ctx.db["projects"]
    backfilled = await projects.find(
        {BACKFILL_MARKER: {"$exists": True}}, {BACKFILL_MARKER: 1},
    ).to_list(length=None)
    reverted = 0
    for doc in backfilled:
        marker = doc[BACKFILL_MARKER]
        undo: Dict[str, Any] = {"$unset": {BACKFILL_MARKER: ""}}
        if "previous" in marker:
            undo["$set"] = {"workflow_id": marker["previous"]}
        else:
            undo["$unset"]["workflow_id"] = ""
        result = await projects.update_one(
            {"_id": doc["_id"], "workflow_id": marker["written"]}, undo,
        )
        reverted += result.modified_count
    return {"reverted": reverted, "kept": len(backfilled) - reverted}
