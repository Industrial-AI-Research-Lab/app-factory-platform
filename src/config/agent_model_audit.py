"""Fail-fast startup audit for enabled agent model contracts."""

from __future__ import annotations

import logging
from typing import Any

from llm.agent_model_params import (
    AgentModelParamsValidationError,
    MODEL_PARAM_FIELDS,
    ModelConfigResolutionError,
    materialize_agent_model_params,
    validate_agent_model_params,
)
from llm.effective_agent_model_validation import validate_agent_model_params_for_tenant

logger = logging.getLogger(__name__)


async def _validation_issue(document: dict[str, Any], *, storage) -> str | None:
    materialized = materialize_agent_model_params(document)
    params = {field: materialized[field] for field in MODEL_PARAM_FIELDS}
    try:
        await validate_agent_model_params_for_tenant(
            **params,
            tenant_id=document.get("tenant_id"),
            storage=storage,
        )
        return None
    except AgentModelParamsValidationError as exc:
        if exc.code in {"model_unavailable", "connection_stale", "ambiguous_model"}:
            # Catalog availability is checked again at call time. A saved route
            # may disappear or the startup refresh may still be pending; neither
            # makes the persisted agent configuration invalid.
            try:
                await validate_agent_model_params(
                    **params,
                    storage=storage,
                    system_bifrost=True,
                )
            except (AgentModelParamsValidationError, ModelConfigResolutionError) as invalid:
                logger.warning(
                    "[AGENT_MODEL_AUDIT] tenant_id=%s agent=%s route_status=%s fallback_error=%s",
                    document.get("tenant_id"), document.get("_id"), exc.code, invalid,
                )
            else:
                logger.warning(
                    "[AGENT_MODEL_AUDIT] tenant_id=%s agent=%s route_status=%s",
                    document.get("tenant_id"), document.get("_id"), exc.code,
                )
                return None
    except Exception as exc:
        logger.warning(
            "[AGENT_MODEL_AUDIT] tenant_id=%s agent=%s — connection catalog check "
            "failed, using models_cache: %r",
            document.get("tenant_id"),
            document.get("_id"),
            exc,
        )
    try:
        await validate_agent_model_params(**params, storage=storage)
    except AgentModelParamsValidationError as exc:
        effort = params["reasoning_effort"]
        # A catalog can list its own effort levels, and once it changes, a level that
        # was valid when saved looks like a made-up one.
        if exc.field == "reasoning_effort" and isinstance(effort, str):
            logger.warning(
                "[AGENT_MODEL_AUDIT] tenant_id=%s agent=%s code=%s effort=%s — "
                "keeping a reasoning effort the model does not support, project "
                "runs drop it: %s",
                document.get("tenant_id"),
                document.get("_id"),
                exc.code,
                effort,
                exc,
            )
            return None
        return str(exc)
    except ModelConfigResolutionError as exc:
        return str(exc)
    return None


async def assert_enabled_agent_model_params_ready(storage) -> None:
    """Reject startup when any enabled Mongo agent has an invalid model contract."""
    documents = await storage.get_agent_configurations(enabled_only=True)
    issues: list[str] = []
    for document in documents:
        if not isinstance(document, dict):
            continue
        issue = await _validation_issue(document, storage=storage)
        if issue is None:
            continue
        agent_id = str(document.get("_id") or "?")
        tenant_id = str(document.get("tenant_id") or "?")
        detail = f"tenant_id={tenant_id} agent={agent_id} error={issue}"
        issues.append(detail)
        logger.error("[AGENT_MODEL_AUDIT] %s", detail)

    if not issues:
        logger.info(
            "[AGENT_MODEL_AUDIT] enabled_agents=%d status=ready",
            len(documents),
        )
        return

    preview = "; ".join(issues[:8])
    suffix = f" (+{len(issues) - 8} more)" if len(issues) > 8 else ""
    raise RuntimeError(
        "[AGENT_MODEL_AUDIT] Enabled agent model migration required before "
        f"runtime: {preview}{suffix}. Run "
        "python -m scripts.migrate_agent_model_params --apply"
    )
