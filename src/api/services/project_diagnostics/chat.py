import logging
import os

import httpx
from fastapi import HTTPException
from pymongo.errors import PyMongoError
from uuid import UUID, uuid5

from storage.message_store import DIAGNOSTIC_ANSWER, DIAGNOSTIC_QUESTION

from .answer import display_tool, explain
from .intent import classify_refusal, plan_question
from .model_route import question_model
from .project_report import answer_project_question, report_sources
from .journal import (
    recent_calls,
    recent_diagnostic_answers,
    recent_tool_names,
    select_call,
)
from .loki import LokiFinding, read_call_logs
from .outcomes import describe_outcomes
from .run_errors import run_error_summary
from .run_state import describe_run_state
from .thread import question_id, record_once
from .tool_access import describe_tool_access
from .tool_offerings import recent_agent_names

logger = logging.getLogger(__name__)


async def is_diagnostic_chat(storage, project):
    tenant_id = project.get("tenant_id")
    if not tenant_id:
        return False
    settings = await storage.get_tenant_settings(tenant_id) or {}
    return settings.get("assistant_enabled") is True


async def diagnostic_run(storage, project_id, requested):
    if requested is not None:
        row = await storage.db.runs.find_one(
            {"project_id": project_id, "run_id": requested, "deleted_at": None},
            {"run_id": 1},
        )
        if not row:
            raise HTTPException(
                status_code=404, detail="Запуск не найден в этом проекте"
            )
        return row["run_id"]
    active = await storage.get_active_run(project_id)
    return active["run_id"] if active else None


async def _answer_plan(
    plan, client, model, store, project_id, tenant_id, run_id, before, *, asked_at=None
):
    if plan.action == "tool_access":
        return await describe_tool_access(
            store.db,
            project_id,
            tenant_id,
            run_id,
            plan.agent,
            plan.tool,
            before,
            asked_at=asked_at,
        )
    if plan.action == "run_state":
        return await describe_run_state(store.db.db, project_id, tenant_id, run_id)
    if plan.action == "help":
        return (
            "Я могу объяснить задачу проекта и выводы из отчёта, посмотреть, чего ждёт запуск, "
            "или разобраться в ошибке. Для проверки доступа к MCP назовите агента и инструмент."
        )
    if plan.action == "list_calls":
        rows = await recent_calls(store.messages, project_id, run_id, before, plan.tool)
        if not rows:
            return "В журнале этого запуска нет подходящих завершённых вызовов."
        states = {"ok": "успешно", "error": "ошибка"}
        lines = [
            f"• {display_tool((row.get('data') or {}).get('name'))} — {states.get(row.get('status'), 'итог неизвестен')}"
            for row in rows
        ]
        return (
            "Последние завершённые вызовы по журналу AppFactory, начиная с самого свежего.\n\n"
            + "\n".join(lines)
        )
    call = await select_call(
        store.messages,
        project_id,
        run_id,
        before,
        plan.tool,
        prefer_failure=plan.action == "explain_failure",
    )
    broader = ""
    if not plan.tool and plan.action in {"check_status", "explain_failure"}:
        broader = await run_error_summary(
            store.db.db,
            project_id,
            tenant_id,
            run_id,
            before,
            asked_at,
            has_tool=bool(call),
        )
        if broader is None:
            return "Данные выбранного запуска недоступны."
        if not call:
            state = await describe_run_state(
                store.db.db, project_id, tenant_id, run_id, brief=True
            )
            return f"{broader.strip()} {state}"
    if not call:
        return (
            "В журнале текущего запуска такого вызова нет. Можно спросить, какие инструменты вызывались."
            if plan.tool
            else "В журнале текущего запуска пока нет вызовов инструментов."
        )
    finding = LokiFinding("no_match")
    if call.call:
        finding = await read_call_logs(
            os.getenv("AppFactory_METAAGENT_GRAFANA_MCP"),
            os.getenv("AppFactory_METAAGENT_LOKI_UID"),
            os.getenv("AppFactory_METAAGENT_LOKI_SELECTOR"),
            tenant_id,
            project_id,
            call.call,
            call.result,
        )
    logger.info(
        "[METAAGENT] project=%s run=%s call_message_id=%s journal=%s loki=%s http_status=%s",
        project_id,
        run_id,
        (call.call or {}).get("id"),
        call.status,
        finding.state,
        finding.http_status,
    )
    if plan.action == "check_status":
        history = await describe_outcomes(
            store.messages, project_id, run_id, before, plan.tool
        )
        if call.status == "pending":
            history += (
                f" По новому вызову {display_tool(call.name)} результата пока нет."
            )
        if finding.http_status:
            history += f" Для {display_tool(call.name)} в Loki зафиксирован HTTP {finding.http_status}."
        elif finding.state == "matched" and plan.tool:
            history += f" Запись о вызове {display_tool(call.name)} найдена и в Loki."
        elif finding.state == "unavailable":
            history += " Сейчас Loki недоступен."
        state = await describe_run_state(
            store.db.db, project_id, tenant_id, run_id, brief=True
        )
        return " ".join(filter(None, [history, broader, state]))
    refusal = "unspecified"
    if call.status != "ok" and finding.http_status == 403 and finding.clues:
        try:
            refusal = await classify_refusal(client, model, finding.clues)
        except (httpx.HTTPError, ValueError, TypeError, KeyError) as exc:
            logger.warning(
                "[METAAGENT] project=%s refusal_analysis_failed=%s",
                project_id,
                type(exc).__name__,
            )
    answer = explain(call, finding, refusal)
    if broader:
        state = await describe_run_state(
            store.db.db, project_id, tenant_id, run_id, brief=True
        )
        return f"{answer} {broader} {state}"
    return answer


async def _investigate(store, project_id, tenant_id, run_id, message):
    if not run_id:
        return "В этом проекте нет выбранного активного запуска. Укажите запуск для диагностики."
    question = message["content"].strip()
    if not question or len(question) > 4000:
        return "Пришлите короткий вопрос о запуске или названии инструмента, который нужно проверить."
    async with question_model(store.db, tenant_id) as (client, model):
        try:
            previous = await recent_diagnostic_answers(
                store.messages, project_id, run_id, message["sequence"]
            )
            names = await recent_tool_names(
                store.messages, project_id, run_id, message["sequence"]
            )
            agents = await recent_agent_names(
                store.db.db, project_id, run_id, asked_at=message.get("created_at")
            )
            plan = await plan_question(client, model, question, previous, names, agents)
            if plan.action == "project_question":
                facts = await report_sources(
                    store.db.db, project_id, tenant_id, run_id, message["sequence"]
                )
                return await answer_project_question(
                    client, model, facts, question, previous
                )
        except (httpx.HTTPError, ValueError, TypeError, KeyError) as exc:
            logger.warning(
                "[METAAGENT] project=%s planner_failed=%s",
                project_id,
                type(exc).__name__,
            )
            raise HTTPException(503, {"code": "assistant_model_unavailable"}) from exc
        return await _answer_plan(
            plan,
            client,
            model,
            store,
            project_id,
            tenant_id,
            run_id,
            message["sequence"],
            asked_at=message.get("created_at"),
        )


async def reply_in_chat(
    store, emitter, project_id, tenant_id, run_id, user_id, content, request_id
):
    text = content.strip()
    if not run_id:
        raise HTTPException(409, "Выберите запуск для беседы с помощником.")
    if not text or len(text) > 4000:
        raise HTTPException(422, "Введите вопрос длиной от 1 до 4000 символов.")
    qid = question_id(project_id, run_id, user_id, request_id)
    message = await record_once(
        store,
        emitter,
        project_id,
        run_id,
        qid,
        DIAGNOSTIC_QUESTION,
        text,
        {"author_id": user_id},
    )
    return await answer_saved_question(
        store, emitter, project_id, tenant_id, run_id, message
    )


async def answer_saved_question(store, emitter, project_id, tenant_id, run_id, message):
    qid = message["id"]
    aid = str(uuid5(UUID(qid), f"answer:{message['sequence']}"))
    scope = {"project_id": project_id, "run_id": run_id}
    reply = await store.messages.find_one(
        {
            **scope,
            "type": DIAGNOSTIC_ANSWER,
            "data.reply_to": qid,
            "sequence": {"$gt": message["sequence"]},
        },
        {"_id": 0},
        sort=[("sequence", -1)],
    )
    if reply is None:
        try:
            answer = await _investigate(store, project_id, tenant_id, run_id, message)
        except PyMongoError as exc:
            logger.warning(
                "[METAAGENT] project=%s journal_failed=%s",
                project_id,
                type(exc).__name__,
            )
            raise HTTPException(503, {"code": "assistant_evidence_unavailable"}) from exc
        reply = await record_once(
            store,
            emitter,
            project_id,
            run_id,
            aid,
            DIAGNOSTIC_ANSWER,
            answer,
            {"agent_id": "metaagent", "reply_to": qid},
        )
    if not await store.messages.find_one(
        {
            **scope,
            "type": DIAGNOSTIC_QUESTION,
            "id": qid,
            "sequence": message["sequence"],
        },
        {"_id": 1},
    ):
        await store.messages.delete_one(
            {
                **scope,
                "type": DIAGNOSTIC_ANSWER,
                "id": reply["id"],
                "sequence": reply["sequence"],
            }
        )
        raise HTTPException(409, "История запуска изменилась. Откройте беседу заново.")
    return {
        "message": {"id": qid, "sequence": message["sequence"]},
        "intent": {"intent": "project_diagnostics"},
        "routed_to": "metaagent",
    }
