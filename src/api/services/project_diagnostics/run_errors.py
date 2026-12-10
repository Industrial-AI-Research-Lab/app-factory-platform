import re
from datetime import datetime, timedelta, timezone

from schemas import EventSchema
from storage.agent_llm_calls_store import TTL_SECONDS as MODEL_CALL_TTL_SECONDS
from storage.mongo_backend import EVENTS_TTL_SECONDS
from storage.snapshot_anchor import to_naive_utc

from .tool_offerings import capture_boundary, last_recorded_revert


_EVENTS = {
    EventSchema.PROJECT_FAILED: "зафиксирован сбой рабочего процесса",
    EventSchema.TASK_FAILED: "задача агента завершилась ошибкой",
    "task_error": "одна из попыток выполнения задачи завершилась ошибкой",
    EventSchema.AGENT_DELEGATION_FAILED: "возникла ошибка при передаче задачи другому агенту",
    "a2a_agent_failed": "завершился ошибкой вызов внешнего агента",
    EventSchema.AGENT_VALIDATION_TIMEOUT: "истекло время проверки результата агента",
    EventSchema.VALIDATOR_REJECTED: "автоматическая проверка отклонила результат",
    EventSchema.PLUGIN_ERROR: "плагин сообщил об ошибке",
    EventSchema.PROJECT_REVERT_FAILED: "не удалось выполнить откат",
}
_PHASE_FAILED = re.compile(r"^phase\..+\.failed$")


def _started_after(field, revert):
    return {
        "$expr": {
            "$gt": [
                {
                    "$convert": {
                        "input": "$" + field,
                        "to": "date",
                        "onError": None,
                        "onNull": None,
                    }
                },
                revert,
            ]
        }
    }


def _history_within_retention(started_at, asked_at):
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    start = to_naive_utc(started_at)
    until = to_naive_utc(asked_at) if asked_at is not None else now
    retained_since = now - timedelta(
        seconds=min(EVENTS_TTL_SECONDS, MODEL_CALL_TTL_SECONDS)
    )
    return start is not None and until is not None and retained_since < start <= until


async def run_error_summary(
    db, project_id, tenant_id, run_id, before, asked_at, *, has_tool
):
    scope = {"project_id": project_id, "run_id": run_id}
    if not await db.projects.find_one(
        {"project_id": project_id, "tenant_id": tenant_id, "deleted_at": None},
        {"_id": 1},
    ):
        return None
    run = await db.runs.find_one(
        {**scope, "deleted_at": None}, {"run_status": 1, "created_at": 1, "_id": 0}
    )
    if not run:
        return None
    boundary = capture_boundary(asked_at)
    if boundary is None:
        return "Для проверки событий к моменту вопроса недостаточно данных."
    revert = await last_recorded_revert(db, scope, asked_at)
    times = dict(boundary.get("created_at", {}))
    if revert:
        times["$gt"] = revert
    kinds = await db.events.distinct(
        "event_type",
        {
            **scope,
            **({"timestamp": times} if times else {}),
            "event_type": {
                "$in": [
                    *_EVENTS,
                    _PHASE_FAILED,
                    EventSchema.TASK_COMPLETED,
                    EventSchema.PROJECT_COMPLETED,
                ]
            },
        },
    )
    problems = [label for kind, label in _EVENTS.items() if kind in kinds]
    if any(_PHASE_FAILED.fullmatch(kind) for kind in kinds):
        problems.append("один из этапов завершился ошибкой")
    capture = {**scope, **boundary}
    if revert:
        capture.update(_started_after("started_at", revert))
    if await db.agent_llm_calls.find_one(
        {
            **capture,
            "$or": [
                {"response.stop_reason": "error"},
                {"response.error": {"$exists": True, "$nin": [None, ""]}},
            ],
        },
        {"_id": 1},
    ):
        problems.append("обращение к модели завершилось ошибкой")
    system_error = await db.messages.find_one(
        {
            **scope,
            "type": "system",
            "subtype": "error",
            "sequence": {"$lt": before},
            **(_started_after("created_at", revert) if revert else {}),
        },
        {"_id": 0, "data.error_type": 1, "data.reason": 1, "sequence": 1},
        sort=[("sequence", -1)],
    )
    if system_error and not problems:
        problems.append("AppFactory записал системную ошибку")
    if system_error:
        data = system_error.get("data") or {}
        reasons = {
            "configuration_error": "обнаружена ошибка конфигурации запуска",
            "invalid_workflow": "определение рабочего процесса некорректно",
            "output_schema_violation": "результат агента не соответствует ожидаемому формату",
            "validator_retry_limit_exhausted": "исчерпаны попытки исправить результат после проверки",
        }
        problems.extend(
            label
            for code, label in reasons.items()
            if code in (data.get("error_type"), data.get("reason"))
        )
    complete_period = _history_within_retention(
        revert or run.get("created_at"), asked_at
    )
    if problems:
        prefix = (
            "По записям после последнего отката " if revert else "По данным запуска "
        )
        if not complete_period:
            prefix = "В сохранившейся части истории запуска "
        return prefix + ", ".join(problems) + "."
    if run.get("run_status") == "failed":
        return "Сейчас запуск помечен как завершившийся со сбоем. Причину по записям к моменту вопроса подтвердить не удалось."
    if not complete_period:
        return "Полноту истории событий и запросов к модели подтвердить нельзя. Сохранившихся данных недостаточно, чтобы исключить ошибки за весь проверяемый период."
    model_ok = await db.agent_llm_calls.find_one(
        {
            **capture,
            "response.stop_reason": {
                "$in": ["stop", "end_turn", "tool_calls", "tool_use"]
            },
        },
        {"_id": 1},
    )
    proof = []
    if EventSchema.TASK_COMPLETED in kinds:
        proof.append("Задача агента завершилась.")
    if model_ok:
        proof.append("Сохранённый запрос к модели получил ответ.")
    if proof or EventSchema.PROJECT_COMPLETED in kinds:
        clean = (
            "В событиях процесса и записях модели ошибок не зафиксировано."
            if has_tool
            else "В записях этого запуска технических ошибок не зафиксировано."
        )
        if revert:
            clean = "В записях после последнего отката ошибок не зафиксировано."
        return " ".join([clean, *proof])
    if has_tool:
        return "По работе задач и модели отдельных подтверждений пока недостаточно."
    return "Сохранённых сведений о выполнении пока недостаточно, чтобы подтвердить отсутствие ошибок."
