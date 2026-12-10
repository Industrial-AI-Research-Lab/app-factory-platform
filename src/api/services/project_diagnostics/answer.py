import re

from .journal import JournalCall
from .loki import LokiFinding


def display_tool(name):
    if isinstance(name, str) and re.fullmatch(r"[\w.:-]{1,128}", name):
        return f"`{name}`"
    return "инструмента"


def explain(call: JournalCall, finding: LokiFinding, refusal="unspecified") -> str:
    name = display_tool(call.name)
    if call.status == "ok":
        answer = f"В журнале AppFactory вызов {name} отмечен как успешный."
    elif call.status == "error":
        answer = f"Журнал AppFactory подтверждает, что вызов {name} завершился ошибкой."
    elif call.status == "pending":
        answer = f"AppFactory записал начало вызова {name}. Результата в журнале пока нет."
    else:
        answer = f"В журнале AppFactory есть запись о вызове {name}. Его итог определить не удалось."

    if finding.state == "unavailable":
        return (
            answer
            + " Сейчас Loki недоступен, поэтому проверить подробности по логам не удалось."
        )
    if finding.state != "matched":
        return answer + " Подтверждающую запись этого вызова в Loki найти не удалось."
    if call.status == "ok":
        return answer + " В Loki также найдена запись именно об этом вызове."
    if finding.http_status == 403 and refusal == "host":
        return (
            answer
            + " В Loki видно, что MCP-сервер вернул HTTP 403"
            + (" при подключении" if finding.initialize else "")
            + " и отклонил имя хоста в запросе. Проверьте адрес MCP в настройках подключения. "
            "Если адрес верен, добавьте это имя хоста в список разрешённых на MCP-сервере."
        )
    if finding.http_status == 403 and refusal == "credential":
        return (
            answer + " В Loki видно, что MCP-сервер отклонил запрос с HTTP 403 "
            "из-за учётных данных. Проверьте срок действия и настройку учётных данных этого подключения."
        )
    code = finding.http_status
    if code is None:
        return (
            answer
            + " В Loki найдена запись этого вызова, но она не объясняет причину сбоя."
        )
    advice = {
        401: "Проверьте, действительны ли учётные данные подключения к MCP.",
        403: "Сервер запретил запрос. Проверьте правила доступа на MCP-сервере для этого подключения.",
        404: "Проверьте путь к ресурсу в настройках подключения.",
        429: "Подождите перед повтором и проверьте лимит запросов этого подключения.",
    }.get(code)
    if not advice and 500 <= code < 600:
        advice = "Проверьте состояние MCP-сервера или его зависимости."
    return f"{answer} В Loki зафиксирован ответ HTTP {code}. {advice or 'Точная причина по этой записи не установлена.'}"
