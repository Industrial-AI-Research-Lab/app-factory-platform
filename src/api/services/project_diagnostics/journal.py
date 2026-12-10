from dataclasses import dataclass

from storage.message_store import DIAGNOSTIC_ANSWER, pair_tool_records


_FIELDS = {
    "_id": 0,
    "id": 1,
    "type": 1,
    "status": 1,
    "sequence": 1,
    "run_id": 1,
    "created_at": 1,
    "data.name": 1,
    "data.tool_call_id": 1,
}
_PAIR_LIMIT = 128


@dataclass
class JournalCall:
    name: str
    status: str
    call: dict | None
    result: dict | None


def _scope(project_id, run_id, before):
    return {"project_id": project_id, "run_id": run_id, "sequence": {"$lt": before}}


async def recent_diagnostic_answers(messages, project_id, run_id, before):
    scope = {
        **_scope(project_id, run_id, before),
        "type": DIAGNOSTIC_ANSWER,
        "data.agent_id": "metaagent",
        "content": {"$type": "string"},
    }
    rows = (
        await messages.find(
            scope,
            {"_id": 0, "content": {"$substrCP": ["$content", 0, 640]}},
        )
        .sort("sequence", -1)
        .limit(3)
        .to_list(length=3)
    )
    return [row["content"] for row in reversed(rows) if row["content"]]


async def recent_tool_names(messages, project_id, run_id, before):
    rows = (
        await messages.find(
            {
                **_scope(project_id, run_id, before),
                "type": "tool_call",
                "data.name": {"$type": "string"},
            },
            {"_id": 0, "data.name": 1},
        )
        .sort("sequence", -1)
        .limit(32)
        .to_list(length=32)
    )
    return list(
        dict.fromkeys(
            row["data"]["name"] for row in rows if 0 < len(row["data"]["name"]) <= 128
        )
    )


async def recent_calls(messages, project_id, run_id, before, name=None):
    query = {**_scope(project_id, run_id, before), "type": "tool_result"}
    if name:
        query["data.name"] = name
    return (
        await messages.find(query, _FIELDS)
        .sort("sequence", -1)
        .limit(6)
        .to_list(length=6)
    )


async def select_call(messages, project_id, run_id, before, name, *, prefer_failure):
    scope = _scope(project_id, run_id, before)
    if name:
        scope["data.name"] = name
    anchor = None
    if prefer_failure:
        anchor = await messages.find_one(
            {**scope, "type": "tool_result", "status": "error"},
            _FIELDS,
            sort=[("sequence", -1)],
        )
    if not anchor:
        anchor = await messages.find_one(
            {**scope, "type": {"$in": ["tool_call", "tool_result"]}},
            _FIELDS,
            sort=[("sequence", -1)],
        )
    if not anchor:
        return None
    data = anchor.get("data") or {}
    tool_name = data.get("name")
    if not isinstance(tool_name, str):
        tool_name = ""
    is_result = anchor["type"] == "tool_result"
    unpaired = JournalCall(
        tool_name, anchor.get("status") if is_result else "unknown", None, None
    )
    if not data.get("tool_call_id"):
        return unpaired
    query = {
        **scope,
        "type": {"$in": ["tool_call", "tool_result"]},
        "data.name": tool_name,
        "data.tool_call_id": data["tool_call_id"],
    }
    records = (
        await messages.find(query, _FIELDS)
        .sort("sequence", 1)
        .limit(_PAIR_LIMIT + 1)
        .to_list(length=_PAIR_LIMIT + 1)
    )
    if len(records) > _PAIR_LIMIT:
        return unpaired
    outstanding = 0
    for record in records:
        if record["type"] == "tool_call":
            outstanding += 1
            if outstanding > 1:
                return unpaired
        else:
            outstanding = max(0, outstanding - 1)
    for pair in pair_tool_records(records):
        candidate = pair["result"] if is_result else pair["call"]
        if candidate and candidate.get("id") == anchor["id"]:
            result = pair["result"]
            return JournalCall(
                tool_name,
                result.get("status") if result else "pending",
                pair["call"],
                result,
            )
    return unpaired
