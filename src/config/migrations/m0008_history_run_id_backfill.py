"""Unlike the stores, never picks the active run among several, deleted ones included:
which was active when an old record was written is unknown. A record an older
backend on the same database writes after this ran stays without a run and shows in
no run's view.
"""
from __future__ import annotations

from typing import Dict

VERSION = 8
NAME = "history_run_id_backfill"
COLLECTIONS = ("messages", "events")
NO_RUN = {"run_id": {"$in": [None, ""]}}
COUNTS = (
    "filled",
    "filled_projects",
    "no_run",
    "no_run_projects",
    "several_runs",
    "several_runs_projects",
)


async def _fill(db, name: str, logger) -> Dict[str, int]:
    collection = db[name]
    found = dict.fromkeys(COUNTS, 0)
    for project_id in await collection.distinct("project_id", NO_RUN):
        records = {"project_id": project_id, **NO_RUN}
        runs = [
            run
            for run in await db["runs"].distinct("run_id", {"project_id": project_id})
            if run
        ]
        if len(runs) == 1:
            result = await collection.update_many(
                records, {"$set": {"run_id": runs[0]}}
            )
            found["filled"] += result.modified_count
            found["filled_projects"] += 1
            continue
        skipped = await collection.count_documents(records)
        kind = "several_runs" if runs else "no_run"
        found[kind] += skipped
        found[f"{kind}_projects"] += 1
        logger.warning(
            "[MIGRATE] collection=%s project_id=%s reason=%s records=%d runs=%d — left without a run",
            name,
            project_id,
            kind,
            skipped,
            len(runs),
        )
    found["left"] = await collection.count_documents(NO_RUN)
    return found


async def up(ctx) -> Dict[str, Dict[str, int]]:
    return {name: await _fill(ctx.db, name, ctx.logger) for name in COLLECTIONS}
