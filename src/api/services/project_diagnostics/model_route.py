import asyncio
import json
import logging
from contextlib import asynccontextmanager
from dataclasses import replace

from fastapi import HTTPException

from llm.client import LLMClient
from llm.selected_model_routes import SelectedModelRoute, selected_route_document
from llm.connection_profile import reset_connection_profile, set_connection_profile
from llm.connection_resolver import (
    ConnectionResolutionError,
    resolve_connection_profile,
)
from schemas.tenant_schemas import AssistantModel

logger = logging.getLogger(__name__)


async def resolve_assistant_model(storage, tenant_id, selection, *, native_route=None):
    profile, native_id, _ = await resolve_connection_profile(
        storage,
        tenant_id,
        model_id=SelectedModelRoute(native_route)
        if native_route
        else selection.model_id,
        pinned_connection_slug=selection.connection_slug,
    )
    row = profile.catalog_row or {}
    if (
        profile.slug != selection.connection_slug
        or not native_id
        or (
            row.get("canonical_model_id") != selection.model_id
            and not (profile.slug == "system" and profile.provider_type == "bifrost")
        )
        or row.get("match_method") == "unmatched"
    ):
        raise ConnectionResolutionError(
            "model_unavailable",
            "Assistant model is not in the active connection catalog",
        )
    return replace(profile, fallback_models=()), native_id


class CatalogClassifier:
    def __init__(self, llm):
        self.llm = llm

    async def classify(self, model, schema, messages, *, max_tokens=256):
        messages[0][
            "content"
        ] += "\nReturn a JSON object matching this schema: " + json.dumps(
            schema.model_json_schema()
        )
        try:
            async with asyncio.timeout(65):
                result = await self.llm.chat_completion_with_json(
                    model=model, messages=messages, temperature=0, max_tokens=max_tokens
                )
            return schema.model_validate(result)
        except (TimeoutError, RuntimeError, ValueError, TypeError) as exc:
            logger.warning(
                "[METAAGENT] model=%s classification_failed=%s",
                model,
                type(exc).__name__,
            )
            raise HTTPException(
                503,
                {"code": "assistant_model_unavailable"},
            ) from exc


@asynccontextmanager
async def question_model(storage, tenant_id):
    settings = await storage.db.tenant_settings.find_one(
        {"_id": tenant_id}, {"_id": 0, "assistant_model": 1, "metadata": 1}
    )
    selection = selected_route_document(settings or {}).get("assistant_model")
    if selection is None:
        logger.warning("[METAAGENT] tenant=%s assistant_model_not_configured", tenant_id)
        raise HTTPException(503, {"code": "assistant_model_unavailable"})
    try:
        profile, native_id = await resolve_assistant_model(
            storage,
            tenant_id,
            AssistantModel.model_validate(selection),
            **(
                {"native_route": selection["model_id"]}
                if isinstance(selection.get("model_id"), SelectedModelRoute)
                else {}
            ),
        )
    except (ValueError, ConnectionResolutionError) as exc:
        logger.warning(
            "[METAAGENT] tenant=%s route_unavailable=%s", tenant_id, type(exc).__name__
        )
        raise HTTPException(
            503, {"code": "assistant_model_unavailable"}
        ) from exc
    token = set_connection_profile(profile)
    try:
        llm = LLMClient(model_config_storage=storage)
        try:
            logger.info(
                "[METAAGENT] tenant=%s connection=%s model=%s",
                tenant_id,
                profile.slug,
                selection["model_id"],
            )
            yield CatalogClassifier(llm), native_id
        finally:
            await llm.close()
    finally:
        reset_connection_profile(token)
