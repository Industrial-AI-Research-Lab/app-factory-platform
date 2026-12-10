import re
from datetime import datetime, timezone

from schemas import EventSchema


def valid_identifier(value):
    return isinstance(value, str) and re.fullmatch(r"[\w.:-]{1,128}", value) is not None


def capture_boundary(asked_at):
    if asked_at is None:
        return {}
    if isinstance(asked_at, str):
        try:
            asked_at = datetime.fromisoformat(asked_at.replace("Z", "+00:00"))
        except ValueError:
            return None
    if not isinstance(asked_at, datetime):
        return None
    return {
        "created_at": {
            "$lte": asked_at
            if asked_at.tzinfo
            else asked_at.replace(tzinfo=timezone.utc)
        }
    }


async def recent_agent_names(db, project_id, run_id, *, asked_at=None):
    boundary = capture_boundary(asked_at)
    if boundary is None:
        return []
    rows = db.agent_llm_calls.aggregate(
        [
            {
                "$match": {
                    "project_id": project_id,
                    "run_id": run_id,
                    "agent_id": {"$type": "string"},
                    **boundary,
                }
            },
            {"$group": {"_id": "$agent_id", "latest": {"$max": "$created_at"}}},
            {"$sort": {"latest": -1, "_id": 1}},
        ]
    )
    names = []
    async for row in rows:
        name = row["_id"].removesuffix("@" + project_id)
        if valid_identifier(name) and name not in names:
            names.append(name)
            if len(names) == 32:
                break
    return names


def _contains(items, shape, names):
    if shape == "null":
        return False
    if shape != "array" or not isinstance(items, list):
        return None
    complete = True
    for item in items:
        if not isinstance(item, dict):
            complete = False
            continue
        if item.get("_truncated"):
            kept = item.get("_names")
            if not isinstance(kept, list):
                complete = False
                continue
            if any(isinstance(n, str) and n in names for n in kept):
                return True
            if item.get("_original_count") != len(kept) or not all(
                isinstance(n, str) and n for n in kept
            ):
                complete = False
            continue
        function = item.get("function")
        name = item.get("name") or (
            function.get("name") if isinstance(function, dict) else None
        )
        if not isinstance(name, str) or not name:
            complete = False
        elif name in names:
            return True
    return False if complete else None


async def last_recorded_revert(db, scope, asked_at):
    boundary = capture_boundary(asked_at)
    if boundary is None:
        return None
    row = await db.events.find_one(
        {
            "project_id": scope["project_id"],
            "run_id": scope["run_id"],
            "event_type": EventSchema.PROJECT_REVERTED,
            "timestamp": {"$type": "date", **boundary.get("created_at", {})},
        },
        {"_id": 0, "timestamp": 1},
        sort=[("timestamp", -1)],
    )
    return row["timestamp"] if row else None


async def last_capture(
    db, scope, agent_ids, asked_at, *, requested_names=(), after_revert=None
):
    fields = {
        "_id": 0,
        "tool_shape": {"$type": "$request.tools"},
        "use_shape": {"$type": "$response.tool_uses"},
        "no_choice": {"$eq": ["$request.params.tool_choice", "none"]},
        "failed": {
            "$or": [
                {"$eq": ["$response.stop_reason", "error"]},
                {"$ne": [{"$ifNull": ["$response.error", ""]}, ""]},
            ]
        },
        "request.params.tool_choice.function.name": 1,
    }
    for path in ("request.tools", "response.tool_uses"):
        for key in ("name", "function.name", "_truncated", "_original_count", "_names"):
            fields[f"{path}.{key}"] = 1
    boundary = capture_boundary(asked_at)
    if boundary is None:
        return None
    query = {**scope, "agent_id": {"$in": agent_ids}, **boundary}
    if after_revert is not None:
        query["$expr"] = {
            "$gt": [
                {
                    "$convert": {
                        "input": "$started_at",
                        "to": "date",
                        "onError": None,
                        "onNull": None,
                    }
                },
                after_revert,
            ]
        }
    if requested_names:
        query.update(
            {
                "response.stop_reason": {"$ne": "error"},
                "response.error": {"$in": [None, ""]},
                "$or": [
                    {"response.tool_uses." + path: {"$in": sorted(requested_names)}}
                    for path in ("name", "function.name", "_names")
                ],
            }
        )
    return await db.agent_llm_calls.find_one(
        query, fields, sort=[("created_at", -1), ("_id", -1)]
    )


def requested_tool(capture, names):
    if not capture or capture.get("failed"):
        return False
    response = capture.get("response")
    return (
        isinstance(response, dict)
        and _contains(response.get("tool_uses"), capture.get("use_shape"), names)
        is True
    )


def describe_capture(capture, names):
    if not capture:
        return "Снимка запроса этого агента в выбранном запуске нет. Подтвердить выдачу инструмента на тот момент нельзя."
    req = capture["request"] if isinstance(capture.get("request"), dict) else {}
    resp = capture["response"] if isinstance(capture.get("response"), dict) else {}
    offered = _contains(req.get("tools"), capture.get("tool_shape"), names)
    if offered is None:
        return "Список инструментов в последней записи запроса неполон. По нему нельзя подтвердить выдачу."
    if capture.get("failed"):
        return "Последнее обращение к модели завершилось ошибкой. Подтвердить, какой инструмент модель смогла выбрать, нельзя."
    if not offered:
        return "В последнем сохранённом запросе агента этот инструмент не передавался модели."
    answer = (
        "В последнем сохранённом запросе агента этот инструмент был передан модели."
    )
    params = req.get("params")
    choice = params.get("tool_choice") if isinstance(params, dict) else None
    function = choice.get("function") if isinstance(choice, dict) else None
    forced = function.get("name") if isinstance(function, dict) else None
    if capture.get("no_choice") or (isinstance(forced, str) and forced not in names):
        return answer + " В этом запросе режим выбора исключал его вызов."
    chosen = (
        _contains(resp.get("tool_uses"), capture.get("use_shape"), names)
        if capture.get("use_shape") == "array"
        else None
    )
    if chosen is True:
        return answer + " В ответе модель запросила его вызов."
    if chosen is False:
        return answer + " В этом ответе модель его не выбрала."
    return answer + " Запись ответа модели не позволяет подтвердить выбор инструмента."
