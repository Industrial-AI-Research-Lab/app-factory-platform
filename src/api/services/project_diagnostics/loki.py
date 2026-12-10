import asyncio
import json
import logging
import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from uuid import UUID

from tools.external_mcp import ExternalMCPClient, ExternalMCPConfig

logger = logging.getLogger(__name__)

_HTTP_ERROR = re.compile(
    r"\[EXTERNAL_MCP\] \[HTTP_RPC\] tenant=(\S+) server=\S+ method=(\S+) "
    r"endpoint=\S+ status=(\d{3}) body_preview=(.*)"
)
_HTTP_EXCEPTION = re.compile(
    r"\[EXTERNAL_MCP\] \[HTTP_RPC\] tenant=(\S+) server=\S+ method=\S+ endpoint=\S+ exc_type=\w+ msg=.*"
)
_OLDER_OUTCOME = re.compile(
    r"\[EXTERNAL_MCP\] project=(\S+) tool=\S+ (?:remote_http|stdio_image)=\S+ — call (?:completed|failed: .*)"
)
_PUBLIC_TERMS = frozenset(
    "access allow allowed allowlist authentication authorization blocked caller certificate "
    "credential credentials denied disallowed domain expired forbidden grant host hostname invalid "
    "insufficient key list missing no not only origin permission permissions rejected required role "
    "scope scopes token unauthorized untrusted valid whitelist".split()
)


@dataclass(frozen=True)
class LokiFinding:
    state: str
    http_status: int | None = None
    initialize: bool = False
    clues: tuple[str, ...] = ()


def interpret_loki(payload, entry_id, tenant_id, project_id):
    if not isinstance(payload, dict) or not isinstance(
        payload.get("streams", []), list
    ):
        return LokiFinding("unavailable")
    metadata = payload.get("metadata")
    if not isinstance(metadata, dict) or not isinstance(
        metadata.get("linesReturned"), int
    ):
        return LokiFinding("unavailable")
    marker = "tool_call_message_id=" + entry_id
    matched = False
    for stream in payload.get("streams", []):
        if not isinstance(stream, dict) or not isinstance(stream.get("lines"), list):
            continue
        for row in stream["lines"]:
            line = row.get("line") if isinstance(row, dict) else None
            if not isinstance(line, str):
                continue
            header, _, message = line.partition(" | ")
            if message.endswith(" " + marker):
                message = message[: -len(marker) - 1]
            elif message.startswith(marker + " "):
                message = message[len(marker) + 1 :]
            else:
                continue
            if header.endswith(" tools.external_mcp"):
                transport = _HTTP_ERROR.fullmatch(message)
                if transport and transport[1] == tenant_id:
                    code = int(transport[3])
                    words = re.findall(r"[a-z]+", transport[4][:600].lower())
                    clues = tuple(word for word in words if word in _PUBLIC_TERMS)[:32]
                    return LokiFinding(
                        "matched", code, transport[2] == "initialize", clues
                    )
                problem = _HTTP_EXCEPTION.fullmatch(message)
                if problem and problem[1] == tenant_id:
                    matched = True
            if header.endswith(" tools.mcp_executor"):
                previous = _OLDER_OUTCOME.fullmatch(message)
                if previous and previous[1] == project_id:
                    matched = True
            if header.endswith(" tools.external_call_outcome") and message.startswith(
                f"[EXTERNAL_MCP] project={project_id} tool="
            ):
                matched = True
    return LokiFinding("matched" if matched else "no_match")


def _timestamp(value):
    if isinstance(value, str):
        try:
            value = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    if not isinstance(value, datetime):
        return None
    return (
        value.astimezone(timezone.utc)
        if value.tzinfo
        else value.replace(tzinfo=timezone.utc)
    )


async def read_call_logs(
    endpoint, datasource, selector, tenant_id, project_id, call, result
):
    entry = call.get("id")
    try:
        if str(UUID(entry)) != entry:
            return LokiFinding("no_match")
    except (TypeError, ValueError, AttributeError):
        return LokiFinding("no_match")
    start = _timestamp(call.get("created_at"))
    end = _timestamp((result or {}).get("created_at")) or start
    if not start or end < start:
        return LokiFinding("no_match")
    if not endpoint or not datasource or not selector:
        return LokiFinding("unavailable")
    client = ExternalMCPClient(
        ExternalMCPConfig(
            server_id="project-diagnostics",
            tenant_id=tenant_id,
            endpoint=endpoint,
            mode="streamable-http",
            timeout_seconds=8,
        )
    )
    try:
        async with asyncio.timeout(15):
            try:
                response = await client.call_tool(
                    "query_loki_logs",
                    {
                        "datasourceUid": datasource,
                        "logql": selector
                        + " |= "
                        + json.dumps("tool_call_message_id=" + entry),
                        "startRfc3339": (
                            max(start, end - timedelta(minutes=10))
                            - timedelta(minutes=1)
                        ).isoformat(),
                        "endRfc3339": (end + timedelta(minutes=1)).isoformat(),
                        "limit": 70,
                        "direction": "backward",
                        "format": "compact",
                    },
                )
            finally:
                await client.disconnect()
        if response.get("status") != "success":
            return LokiFinding("unavailable")
        data = response.get("data")
        if data is None:
            data = json.loads(response.get("text", ""))
        return interpret_loki(data, entry, tenant_id, project_id)
    except Exception as exc:
        logger.warning(
            "[METAAGENT] project=%s call=%s loki_failed=%s",
            project_id,
            entry,
            type(exc).__name__,
        )
        return LokiFinding("unavailable")
