import logging

from config.tool_configuration_schema import (
    tool_doc_matches_allow_ref,
    tool_wire_name_from_doc,
)
from tools.agent_allowed_tools import effective_allowed_tool_ids
from tools.mcp_tool_ids import resolve_mcp_tool_doc

from .agent_location import journal_at, other_agent_runs, public_title, run_link
from .answer import display_tool
from .tool_offerings import (
    capture_boundary,
    describe_capture,
    last_capture,
    last_recorded_revert,
    recent_agent_names,
    requested_tool,
    valid_identifier,
)

logger = logging.getLogger(__name__)


async def _current_agent(storage, project, tenant, agent, participated):
    config_id = project.get("configuration_id")
    if config_id:
        saved = await storage.db.project_configurations.find_one(
            {
                "project_id": project["project_id"],
                "tenant_id": tenant,
                "$or": [{"_id": config_id}, {"configuration_id": config_id}],
            },
            {
                "_id": 0,
                "agents.name": 1,
                "agents.agent_id": 1,
                "agents.enabled": 1,
                "agents.allowed_tools": 1,
                "agents.allowed_mcp_tools": 1,
            },
        )
        agents = (saved or {}).get("agents")
        for cfg in agents if isinstance(agents, list) else []:
            if isinstance(cfg, dict) and agent in (
                cfg.get("name"),
                cfg.get("agent_id"),
            ):
                return cfg, True, "конфигурации проекта"
        return None, participated, "конфигурации проекта"
    if not participated and project.get("workflow_id"):
        workflow = await storage.get_workflow_definition(
            project["workflow_id"], tenant_id=tenant
        )
        if workflow and workflow.get("tenant_id") in (tenant, "__system__", None):
            nodes = workflow.get("nodes")
            participated = isinstance(nodes, list) and any(
                isinstance(n, dict) and n.get("agent_type") == agent for n in nodes
            )
    if not participated:
        return None, False, "настройках агента"
    resolved = await storage.resolve_agent_configuration(tenant, agent)
    return (resolved.document if resolved else None), True, "настройках агента"


async def _project_for_run(db, project_id, tenant_id, run_id):
    project = await db.projects.find_one(
        {"project_id": project_id, "tenant_id": tenant_id, "deleted_at": None},
        {
            "_id": 0,
            "project_id": 1,
            "title": 1,
            "configuration_id": 1,
            "workflow_id": 1,
        },
    )
    if project and await db.runs.find_one(
        {"project_id": project_id, "run_id": run_id, "deleted_at": None}, {"_id": 1}
    ):
        return project
    return None


async def describe_tool_access(
    storage, project_id, tenant_id, run_id, agent, tool, before, *, asked_at=None
):
    db = storage.db
    project = await _project_for_run(db, project_id, tenant_id, run_id)
    if not project:
        return "Данные выбранного запуска недоступны."
    agent = agent.removesuffix("@" + project_id) if isinstance(agent, str) else ""
    if not agent:
        agents = await recent_agent_names(db, project_id, run_id, asked_at=asked_at)
        if len(agents) == 1:
            agent = agents[0]
        elif agents:
            return (
                "Уточните, какого агента проверить. В этом запуске есть записи: "
                + ", ".join(display_tool(n) for n in agents[:6])
                + ". Укажите также имя инструмента."
            )
    if not valid_identifier(agent) or not valid_identifier(tool):
        return "Напишите имя агента и имя MCP-инструмента, доступ к которому хотите проверить."
    local = await _access_in_run(
        storage,
        project,
        tenant_id,
        run_id,
        agent,
        tool,
        {"sequence": {"$lt": before}},
        asked_at,
    )
    if local:
        return local
    origin = f"В проекте «{public_title(project)}» нет сведений о работе агента {display_tool(agent)} в выбранном запуске."
    matches = await other_agent_runs(db, tenant_id, project_id, run_id, agent, asked_at)
    logger.info(
        "[METAAGENT] project=%s run=%s agent=%s other_matching_runs=%d",
        project_id,
        run_id,
        agent,
        len(matches),
    )
    if len(matches) == 1:
        target, rid = matches[0]
        target = await _project_for_run(db, target["project_id"], tenant_id, rid)
        if target:
            reply = await _access_in_run(
                storage,
                target,
                tenant_id,
                rid,
                agent,
                tool,
                journal_at(capture_boundary(asked_at)["created_at"]["$lte"]),
                asked_at,
            )
            if reply:
                return f"{origin}\n\nДанные из другого запуска — {run_link(target, rid)}.\n\n{reply}"
    if len(matches) > 1:
        options = "\n".join("• " + run_link(p, rid) for p, rid in matches[:3])
        return f"{origin}\n\nУ агента есть записи в нескольких запусках. Откройте нужный, чтобы проверить инструмент.\n\n{options}"
    return (
        origin
        + " По доступным данным подтвердить, получал ли он этот инструмент, не удалось."
    )


async def _access_in_run(
    storage, project, tenant_id, run_id, agent, tool, journal_bounds, asked_at
):
    db = storage.db
    project_id = project["project_id"]
    scope = {"project_id": project_id, "run_id": run_id}
    agent_ids = [agent, f"{agent}@{project_id}"]
    events = {
        **scope,
        "type": {"$in": ["tool_call", "tool_result"]},
        "data.agent_id": {"$in": agent_ids},
        **journal_bounds,
    }
    capture = await last_capture(db, scope, agent_ids, asked_at)
    participated = capture is not None or bool(
        await db.messages.find_one(events, {"_id": 1})
    )
    cfg, in_project, source = await _current_agent(
        storage, project, tenant_id, agent, participated
    )
    if not in_project:
        return None

    registered = await resolve_mcp_tool_doc(storage, tenant_id, tool)
    wire = tool_wire_name_from_doc(registered) if registered else tool
    names = {n for n in (wire, tool) if valid_identifier(n)}
    call = await db.messages.find_one(
        {**events, "data.name": {"$in": list(names)}}, {"_id": 1}
    )
    revert = await last_recorded_revert(db, scope, asked_at) if capture else None
    if revert:
        capture = await last_capture(
            db, scope, agent_ids, asked_at, after_revert=revert
        )
    capture_summary = describe_capture(capture, names)
    if capture and not requested_tool(capture, names):
        request = await last_capture(
            db, scope, agent_ids, asked_at, requested_names=names, after_revert=revert
        )
        if requested_tool(request, names):
            capture_summary = "На одном из предыдущих шагов этого запуска модель запросила вызов инструмента."
    if revert:
        capture_summary = (
            "Проверены запросы после отката. " + capture_summary
            if capture
            else "После отката подтверждённых запросов этого агента к модели нет. По старой истории установить его доступ на текущем шаге нельзя."
        )
    parts = [
        f"Агент {display_tool(agent)}, инструмент {display_tool(wire)}.",
        capture_summary,
    ]
    parts.append(
        "В журнале запуска есть запись вызова этим агентом."
        if call
        else "В журнале этого запуска вызов инструмента этим агентом не записан."
    )
    if not registered:
        parts.append(
            "Сейчас в доступном каталоге тенанта такой MCP-инструмент не найден. Проверьте его имя и регистрацию подключения."
        )
    elif not registered.get("enabled", True):
        parts.append(
            "Сейчас инструмент зарегистрирован, но отключён в настройках MCP. Проверьте, должен ли он быть включён."
        )
    elif cfg is not None and cfg.get("enabled") is False:
        parts.append(
            "В текущей конфигурации сам агент отключён. Проверьте, должен ли он быть включён."
        )
    elif cfg is None or any(
        value is not None
        and (
            not isinstance(value, list)
            or any(not isinstance(ref, str) for ref in value)
        )
        for value in (cfg.get("allowed_tools"), cfg.get("allowed_mcp_tools"))
    ):
        parts.append(
            f"Сейчас инструмент включён. Действующие разрешения агента в {source} подтвердить не удалось."
        )
    else:
        allowed = effective_allowed_tool_ids(cfg)
        if any(tool_doc_matches_allow_ref(registered, ref) for ref in allowed):
            parts.append(
                f"По текущим настройкам инструмент включён и разрешён в {source}."
            )
        else:
            parts.append(
                f"По текущим настройкам инструмент зарегистрирован и включён. В {source} его нет в разрешённом списке. Если он нужен агенту, добавьте его в список MCP-инструментов агента."
            )
    logger.info(
        "[METAAGENT] project=%s run=%s agent=%s tool=%s access_capture=%s journal_call=%s",
        project_id,
        run_id,
        agent,
        tool,
        capture is not None,
        bool(call),
    )
    return " ".join(parts)
