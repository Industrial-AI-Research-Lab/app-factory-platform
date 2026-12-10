import re

from schemas.approval_schema import ApprovalStatus


_PHASES = {
    "requirements": "сбор требований",
    "planning": "планирование",
    "execution": "выполнение",
    "qa": "проверка качества",
    "review": "проверка результата",
    "deployment": "развёртывание",
}
_STATUSES = {
    "initialized": "Запуск инициализирован.",
    "running": "В AppFactory запуск отмечен как выполняющийся.",
    "completed": "Запуск завершён.",
    "failed": "Запуск завершился ошибкой.",
    "cancelled": "Запуск отменён.",
    "paused": "Запуск приостановлен.",
    "stopped": "Запуск остановлен.",
}
_NOT_EXECUTING = {"completed", "failed", "cancelled", "paused", "stopped"}
_SUBJECTS = {
    "requirements": "требований",
    "plan": "плана",
    "output": "результата",
    "deploy": "развёртывания",
}


def _field(doc, key):
    value = doc.get(key)
    return value.strip() if isinstance(value, str) else ""


def _public_label(value):
    if len(value) <= 64 and re.fullmatch(r"[^\W_]+(?:[ -][^\W_]+)*", value):
        return f"«{value}»"
    return ""


async def _decision(db, scope):
    card = await db.messages.find_one(
        {**scope, "type": "approval", "status": {"$in": ["approved", "rejected"]}},
        {"_id": 0, "status": 1, "subtype": 1},
        sort=[("sequence", -1)],
    )
    if not card:
        return ""
    label = _field(card, "subtype")
    subject = _SUBJECTS.get(label) or _public_label(label)
    name = "Согласование" + (f" {subject}" if subject else "")
    if card["status"] == "approved":
        return f"{name} пройдено. "
    return f"{name} отклонено. "


async def describe_run_state(db, project_id, tenant_id, run_id, *, brief=False):
    project = await db.projects.find_one(
        {"project_id": project_id, "tenant_id": tenant_id},
        {"_id": 0, "status": 1, "current_phase": 1, "approval_mode": 1},
    )
    if not project:
        return "Состояние проекта недоступно."
    scope = {"project_id": project_id, "run_id": run_id}
    run = await db.runs.find_one(
        {**scope, "deleted_at": None},
        {"_id": 0, "run_status": 1, "workflow_phase": 1, "active": 1},
    )
    if not run:
        return "Выбранный запуск больше недоступен."
    active = run.get("active") is True
    run_status = _field(run, "run_status")
    status = (_field(project, "status") if active else "") or run_status
    phase = (_field(project, "current_phase") if active else "") or _field(
        run, "workflow_phase"
    )
    phase_name = _PHASES.get(phase) or _public_label(phase)
    phase_text = f" Этап — {phase_name}." if phase_name else ""
    if active and status != run_status and run_status in _NOT_EXECUTING:
        return "Отметки состояния проекта и запуска расходятся. Текущую причину ожидания подтвердить не удалось."
    summary = (
        _STATUSES.get(status, "Подтверждённого статуса выполнения нет.") + phase_text
    )
    if status in _NOT_EXECUTING:
        if brief:
            return _STATUSES[status]
        decision = await _decision(db, scope)
        if status == "completed":
            return decision + "Запуск завершён. Дальнейших шагов в этом запуске нет."
        return decision + summary
    # Project-wide legacy approvals cannot identify which run is waiting.
    gates = (
        await db.messages.find(
            {**scope, "type": "approval", "status": ApprovalStatus.PENDING.value},
            {"_id": 0, "subtype": 1, "data.approval_id": 1, "data.gate_node_id": 1},
        )
        .sort("sequence", -1)
        .limit(2)
        .to_list(length=2)
    )
    if not gates:
        if brief:
            return summary
        decision = await _decision(db, scope)
        return (
            decision
            + summary
            + " Открытых согласований, привязанных к этому запуску, нет."
        )
    if not active:
        return (
            summary
            + " Это неактивный запуск. В его истории осталось открытое согласование."
        )
    if project.get("approval_mode") == "auto":
        return (
            summary
            + " В журнале есть открытая карточка, но в автоматическом режиме решение пользователя для продолжения не требуется."
        )
    gate = gates[0]
    data = gate.get("data")
    if (
        project.get("approval_mode") != "human"
        or status not in {"running", "awaiting_approval", "waiting_for_approval"}
        or not isinstance(data, dict)
        or not _field(data, "approval_id")
        or not _field(data, "gate_node_id")
    ):
        return (
            summary
            + " В чате есть открытый запрос на согласование. По этой записи нельзя подтвердить, что он приостановил процесс."
        )
    if len(gates) > 1:
        return (
            summary
            + " У запуска несколько открытых запросов на согласование. Проверьте их карточки в чате."
        )
    label = _field(gate, "subtype")
    subject = _SUBJECTS.get(label)
    waiting = (
        f"Запуск ждёт вашего согласования {subject}."
        if subject
        else "Запуск ждёт вашего согласования."
    )
    if brief:
        return waiting
    card = _public_label(label) if not subject else ""
    action = (
        "Откройте карточку согласования"
        + (f" {card}" if card else "")
        + " в чате. Если всё верно, подтвердите её, чтобы продолжить."
    )
    return waiting + phase_text + " " + action
