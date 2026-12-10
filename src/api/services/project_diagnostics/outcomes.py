from .answer import display_tool


_FIELDS = {"_id": 0, "sequence": 1, "data.name": 1}
_NEWEST = [("sequence", -1)]


def _name(row):
    data = row.get("data")
    value = data.get("name") if isinstance(data, dict) else None
    return value if isinstance(value, str) else ""


async def describe_outcomes(messages, project_id, run_id, before, tool):
    scope = {
        "project_id": project_id,
        "run_id": run_id,
        "type": "tool_result",
        "sequence": {"$lt": before},
    }
    focus = {**scope, "data.name": tool} if tool else scope
    failure = await messages.find_one(
        {**focus, "status": "error"}, _FIELDS, sort=_NEWEST
    )
    success = None
    if not failure:
        success = await messages.find_one(
            {**focus, "status": "ok"}, _FIELDS, sort=_NEWEST
        )
        if not success:
            return "В журнале этого запуска нет подходящих завершённых вызовов с известным результатом."
        if tool:
            failure = await messages.find_one(
                {**scope, "status": "error", "sequence": {"$lt": success["sequence"]}},
                _FIELDS,
                sort=_NEWEST,
            )
        if not failure:
            return f"В результатах вызовов инструментов ошибок нет. Последний успешный вызов — {display_tool(_name(success))}."

    failed_name = _name(failure)
    failed = display_tool(failed_name)
    answer = f"Вызов {failed} завершился ошибкой."
    later = {
        **scope,
        "status": "ok",
        "sequence": {"$gt": failure["sequence"], "$lt": before},
    }
    if not success:
        success = await messages.find_one(later, _FIELDS, sort=_NEWEST)
    if not success:
        return answer + " После этой ошибки в журнале пока нет успешного вызова."
    successful_name = _name(success)
    if not failed_name or not successful_name:
        return (
            answer
            + " Позднее появился успешный результат. По записям нельзя сравнить названия инструментов."
        )
    if successful_name == failed_name:
        return (
            answer
            + f" Позднее зарегистрирован успешный вызов того же инструмента {failed}."
        )
    if tool == successful_name:
        answer = f"Позже {display_tool(successful_name)} действительно сработал успешно. Ошибку перед ним вернул другой инструмент — {failed}."
    else:
        answer += f" После него успешно сработал другой инструмент — {display_tool(successful_name)}."
    same_tool = await messages.find_one({**later, "data.name": failed_name}, {"_id": 1})
    if same_tool:
        return answer + f" У {failed} после ошибки тоже есть успешный вызов."
    return (
        answer
        + f" У {failed} более поздний успешный вызов в этом запуске не зафиксирован."
    )
