import logging
import os
from typing import get_args

from fastapi import HTTPException

from api import deps
from schemas.auth_schemas import (
    MAX_PREFERENCES_VERSION,
    AccountLocale,
    AccountPreferences,
    AccountPreferencesPatch,
    AccountTheme,
)

logger = logging.getLogger(__name__)


def preferences_write_enabled() -> bool:
    configured_value = os.getenv("ACCOUNT_PREFERENCES_WRITE_ENABLED", "").strip()
    return configured_value.lower() == "true"


def read_preferences(user: dict) -> AccountPreferences:
    stored = user.get("preferences", {})
    if not isinstance(stored, dict):
        logger.warning("[ACCOUNT_PREFERENCES] user_id=%s — invalid preferences object", user["_id"])
        return AccountPreferences(locale=None, theme="system", version=None)

    locale, theme, version = stored.get("locale"), stored.get("theme", "system"), stored.get("version", 0)
    if locale is not None and locale not in get_args(AccountLocale):
        logger.warning("[ACCOUNT_PREFERENCES] user_id=%s — invalid locale", user["_id"])
        locale = None
    if theme not in get_args(AccountTheme):
        logger.warning("[ACCOUNT_PREFERENCES] user_id=%s — invalid theme", user["_id"])
        theme = "system"
    if isinstance(version, bool) or not isinstance(version, int) or not 0 <= version <= MAX_PREFERENCES_VERSION:
        logger.warning("[ACCOUNT_PREFERENCES] user_id=%s — invalid version", user["_id"])
        version = None
    return AccountPreferences(locale=locale, theme=theme, version=version)


async def patch_preferences(user: dict, body: AccountPreferencesPatch) -> AccountPreferences:
    if not preferences_write_enabled():
        raise HTTPException(status_code=503, detail={"code": "preferences_write_disabled"})

    storage = deps.get_storage()
    changes = body.model_dump(exclude_unset=True, exclude={"expected_version"})
    updated = await storage.write_account_preferences(user["_id"], body.expected_version, changes)
    if updated is not None:
        return read_preferences(updated)

    current = await storage.get_user_by_native_id(user["_id"])
    if current is None:
        raise HTTPException(status_code=404, detail="User not found")
    version = read_preferences(current).version
    if version == MAX_PREFERENCES_VERSION:
        logger.warning("[ACCOUNT_PREFERENCES] user_id=%s — version exhausted", user["_id"])
    if version is None or version == MAX_PREFERENCES_VERSION:
        raise HTTPException(status_code=500, detail={"code": "preferences_storage_invalid"})
    raise HTTPException(status_code=409, detail={"code": "preferences_version_conflict"})
