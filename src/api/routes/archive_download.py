"""The file name an archived object is saved under.

Objects sit under name-less keys (``…/arch_<hex>``), so the name comes from the
locator record.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import datetime, timezone
from typing import Any, Dict
from urllib.parse import quote

_REF_PREFIX = "arch_"
_SHORT_REF_CHARS = 8
_PATH_SEPARATORS = re.compile(r"[/\\]")
# Controls (CR/LF included), format characters such as the right-to-left
# override that can disguise an extension, surrogates and line separators.
_DROPPED_CATEGORIES = frozenset({"Cc", "Cf", "Cs", "Zl", "Zp"})
# Filesystems stop at 255 bytes per name, the name rides in the signed URL twice
# (plain and percent-encoded), and a repeat download gains " (1)".
_MAX_NAME_BYTES = 200
_MAX_EXTENSION_BYTES = 16


def _visible(text: str) -> str:
    return "".join(ch for ch in text if unicodedata.category(ch) not in _DROPPED_CATEGORIES)


def _fit(name: str) -> str:
    if len(name.encode("utf-8")) <= _MAX_NAME_BYTES:
        return name
    stem, dot, extension = name.rpartition(".")
    suffix = f".{extension}" if dot and stem and len(extension.encode("utf-8")) < _MAX_EXTENSION_BYTES else ""
    head = stem if suffix else name
    budget = _MAX_NAME_BYTES - len(suffix.encode("utf-8"))
    return head.encode("utf-8")[:budget].decode("utf-8", errors="ignore") + suffix


def is_file_artifact(record: Dict[str, Any]) -> bool:
    source = record.get("source")
    return isinstance(source, dict) and source.get("kind") == "file_artifact"


def _utc_day(value: Any) -> str:
    """``YYYY-MM-DD`` of a stored timestamp in UTC; naive values already are UTC
    (Mongo returns them so). Empty when the value is not a readable timestamp."""
    try:
        if isinstance(value, str):
            value = datetime.fromisoformat(value.strip())
        if not isinstance(value, datetime):
            return ""
        if value.tzinfo is not None:
            value = value.astimezone(timezone.utc)
        return value.date().isoformat()
    except (ValueError, OverflowError):
        return ""


def _file_name(path: Any) -> str:
    segments = [_visible(s).strip() for s in _PATH_SEPARATORS.split(str(path or ""))]
    name = next((s for s in reversed(segments) if s), "")
    return "" if name in (".", "..") else name


def _name_part(value: Any) -> str:
    return _PATH_SEPARATORS.sub("_", _visible(str(value or ""))).strip()


def download_filename(record: Dict[str, Any]) -> str:
    ref_id = _name_part(record.get("_id")) or "archive"
    if is_file_artifact(record):
        return _fit(_file_name(record.get("path")) or ref_id)
    tool = _name_part(record.get("tool_id"))
    if not tool:
        return _fit(f"{ref_id}.json")
    short_ref = ref_id.removeprefix(_REF_PREFIX)[:_SHORT_REF_CHARS]
    day = _utc_day(record.get("created_at"))
    return _fit("-".join(part for part in (tool, day, short_ref) if part) + ".json")


def _ascii_fallback(name: str) -> str:
    return "".join(ch if " " <= ch <= "~" and ch not in '"\\%;' else "_" for ch in name)


def download_disposition(record: Dict[str, Any]) -> str:
    """``Content-Disposition`` that makes a browser save the object under its
    download name (RFC 6266): a plain-ASCII ``filename`` for old clients, and
    the real name UTF-8 percent-encoded in ``filename*``, which browsers prefer."""
    return attachment_disposition(download_filename(record))


def data_copy_filename(record: Dict[str, Any], extension: str) -> str:
    # Unlike the raw Download name, no short-ref suffix — only tool + UTC day.
    tool = _name_part(record.get("tool_id"))
    day = _utc_day(record.get("created_at"))
    ext = extension if extension.startswith(".") else f".{extension}"
    if not tool:
        ref_id = _name_part(record.get("_id")) or "archive"
        return _fit(f"{ref_id}{ext}")
    return _fit("-".join(part for part in (tool, day) if part) + ext)


def data_copy_disposition(record: Dict[str, Any], extension: str) -> str:
    return attachment_disposition(data_copy_filename(record, extension))


def attachment_disposition(name: str) -> str:
    fallback = _ascii_fallback(name)
    header = f'attachment; filename="{fallback}"'
    if fallback != name:
        header += f"; filename*=UTF-8''{quote(name, safe='')}"
    return header
