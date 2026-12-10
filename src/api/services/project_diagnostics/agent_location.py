import re
from urllib.parse import quote, urlencode

from .tool_offerings import capture_boundary, valid_identifier


def public_title(project):
    for value in (project.get("title"), project.get("project_id")):
        if isinstance(value, str) and re.fullmatch(r"[\w .-]{1,96}", value.strip()):
            return value.strip()
    return "Проект"


def run_link(project, run_id):
    path = "/monitor/" + quote(project["project_id"], safe="")
    query = urlencode({"assistant_run": run_id})
    short = run_id[:8] if valid_identifier(run_id) else "открыть"
    return f"[{public_title(project)} · запуск {short}]({path}?{query})"


def journal_at(cutoff):
    return {
        "$expr": {
            "$let": {
                "vars": {
                    "at": {
                        "$convert": {
                            "input": "$created_at",
                            "to": "date",
                            "onError": None,
                            "onNull": None,
                        }
                    }
                },
                "in": {"$and": [{"$ne": ["$$at", None]}, {"$lte": ["$$at", cutoff]}]},
            }
        }
    }


async def other_agent_runs(db, tenant, current_project, current_run, agent, asked_at):
    boundary = capture_boundary(asked_at)
    if not boundary:
        return []
    project = await db.projects.find_one(
        {"tenant_id": tenant, "project_id": current_project, "deleted_at": None},
        {"_id": 0, "project_id": 1, "title": 1},
    )
    if not project:
        return []
    ids = [agent, f"{agent}@{current_project}"]
    scope = {
        "project_id": current_project,
        "run_id": {"$type": "string", "$nin": ["", current_run]},
    }
    runs = db.agent_llm_calls.aggregate(
        [
            {"$match": {**scope, "agent_id": {"$in": ids}, **boundary}},
            {"$project": {"run_id": 1}},
            {
                "$unionWith": {
                    "coll": "messages",
                    "pipeline": [
                        {
                            "$match": {
                                **scope,
                                "type": {"$in": ["tool_call", "tool_result"]},
                                "data.agent_id": {"$in": ids},
                                **journal_at(boundary["created_at"]["$lte"]),
                            }
                        },
                        {"$project": {"run_id": 1}},
                    ],
                }
            },
            {"$group": {"_id": "$run_id"}},
            {
                "$lookup": {
                    "from": "runs",
                    "localField": "_id",
                    "foreignField": "run_id",
                    "pipeline": [
                        {"$match": {"project_id": current_project, "deleted_at": None}},
                        {"$project": {"_id": 1}},
                    ],
                    "as": "existing",
                }
            },
            {"$match": {"existing.0": {"$exists": True}}},
            {"$sort": {"_id": 1}},
            {"$limit": 4},
        ]
    )
    return [(project, row["_id"]) for row in await runs.to_list(length=4)]
