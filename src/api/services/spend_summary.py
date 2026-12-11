from __future__ import annotations

import math
from typing import Any, Optional

from storage.spend_limit import spend_limit_for_api

# Run was requested but could not be read; unlike None (no run), the spend fields are reported as unavailable, not as not stopped.
RUN_SPEND_UNAVAILABLE = object()


def finite_float_or_none(value: Any) -> Optional[float]:
    if value is None:
        return None
    try:
        as_float = float(value)
    except (OverflowError, ValueError, TypeError):
        return None
    if not math.isfinite(as_float):
        return None
    return as_float


async def run_document_for_spend(storage: Any, run_id: str | None) -> Any:
    if not run_id or storage is None:
        return None
    get_run = getattr(storage, "get_run", None)
    if not callable(get_run):
        return RUN_SPEND_UNAVAILABLE
    try:
        run = await get_run(run_id)
    except Exception:
        return RUN_SPEND_UNAVAILABLE
    return run if isinstance(run, dict) else RUN_SPEND_UNAVAILABLE


async def spend_fields_for_run(storage: Any, run: Any) -> dict[str, Any]:
    no_run = {
        "spend_limit_usd": None,
        "known_total_usd": None,
        "unknown_count": None,
        "spend_stopped": False,
        "spend_summary_available": False,
    }
    unavailable = {
        "spend_limit_usd": None,
        "known_total_usd": None,
        "unknown_count": None,
        "spend_stopped": None,
        "spend_summary_available": False,
    }
    if run is None:
        return no_run
    if run is RUN_SPEND_UNAVAILABLE or not isinstance(run, dict) or storage is None:
        return unavailable
    run_id = run.get("run_id")
    limit = finite_float_or_none(spend_limit_for_api(run.get("spend_limit_usd")))
    terminal_reason = run.get("terminal_reason")
    spend_stopped = terminal_reason == "spend_limit"
    if not run_id:
        return {
            "spend_limit_usd": limit,
            "known_total_usd": None,
            "unknown_count": None,
            "spend_stopped": spend_stopped,
            "spend_summary_available": False,
        }
    ledger = getattr(storage, "spend_ledger_store", None)
    if ledger is None:
        return {
            "spend_limit_usd": limit,
            "known_total_usd": None,
            "unknown_count": None,
            "spend_stopped": spend_stopped,
            "spend_summary_available": False,
        }
    try:
        summary = await ledger.run_spend_summary(run_id)
        known = finite_float_or_none(summary["known_total_usd"])
        unknown = int(summary["unknown_count"])
    except Exception:
        return {
            "spend_limit_usd": limit,
            "known_total_usd": None,
            "unknown_count": None,
            "spend_stopped": spend_stopped,
            "spend_summary_available": False,
        }
    if known is None:
        return {
            "spend_limit_usd": limit,
            "known_total_usd": None,
            "unknown_count": None,
            "spend_stopped": spend_stopped,
            "spend_summary_available": False,
        }
    return {
        "spend_limit_usd": limit,
        "known_total_usd": known,
        "unknown_count": unknown,
        "spend_stopped": spend_stopped,
        "spend_summary_available": True,
    }
