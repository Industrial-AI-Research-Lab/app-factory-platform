from __future__ import annotations

import argparse
import asyncio
import json
import os
from collections import Counter
from datetime import datetime, timezone

from motor.motor_asyncio import AsyncIOMotorClient
from pymongo.errors import DuplicateKeyError

LEGACY_FIELDS = (
    "llm_provider", "bifrost_vk", "openai_api_key", "bifrost_url",
    "bifrost_provider", "fallback_models",
)
LEGACY_CONNECTION_FIELDS = tuple(field for field in LEGACY_FIELDS if field != "fallback_models")
MIGRATION_OWNER = "tenant_llm_connection_backfill_v5"


def _connection_specs(settings: dict) -> tuple[list[dict], list[str]]:
    selected = settings.get("llm_provider") or "bifrost"
    mismatch = []
    if selected not in ("bifrost", "openai"):
        mismatch.append("unknown_legacy_provider_assumed_bifrost")
        selected = "bifrost"
    global_provider = "bifrost" if os.getenv("USE_BIFROST", "false").strip().lower() == "true" else "openai"
    if selected != global_provider:
        mismatch.append("configured_provider_differs_from_global_transport")
    keys = {
        "bifrost": settings.get("bifrost_vk"),
        "openai": settings.get("openai_api_key"),
    }
    configured = [provider for provider in ("bifrost", "openai") if isinstance(keys[provider], str) and keys[provider].strip()]
    order = sorted(configured, key=lambda provider: (provider != selected, provider))
    if selected not in configured and configured:
        order = sorted(configured, key=lambda provider: (provider == selected, provider))
        mismatch.append("selected_provider_key_missing_env_fallback_preserved")
    if selected in configured and len(configured) > 1:
        mismatch.append("unselected_legacy_key_disabled")
    specs = []
    effective_type = global_provider
    for priority, provider in enumerate(order):
        options = {"legacy_key_source": provider, "legacy_default_model": settings.get("default_model")}
        base_url = None
        enabled = provider == selected
        if effective_type == "bifrost":
            options["provider"] = os.getenv("BIFROST_PROVIDER", "openrouter")
            options["fallback_models"] = settings.get("fallback_models")
        specs.append({
            "tenant_id": settings["_id"],
            "slug": f"legacy-{provider}",
            "type": effective_type,
            "base_url": base_url,
            "api_key": keys[provider].strip(),
            "priority": priority,
            "enabled": enabled,
            "model_aliases": {},
            "manual_prices": {},
            "provider_options": options,
            "catalog_status": "idle",
            "catalog_error": None,
            "catalog_stale": False,
            "active_catalog_generation": None,
            "sync_attempt_id": None,
            "system_env_endpoint": True,
            "version": 1,
        })
    return specs, mismatch


async def preview(db) -> dict:
    counts = Counter()
    tenants = []
    async for settings in db.tenant_settings.find({}):
        specs, mismatch = _connection_specs(settings)
        counts["tenants"] += 1
        counts["connections"] += len(specs)
        counts["without_keys"] += int(not specs)
        fallback_models_retained = not specs and "fallback_models" in settings
        if fallback_models_retained:
            counts["fallback_models_retained"] += 1
        tenants.append({
            "tenant_id": settings.get("_id"),
            "connections": [{"slug": item["slug"], "priority": item["priority"], "enabled": item["enabled"]} for item in specs],
            "mismatch": mismatch,
            "fallback_models_retained": fallback_models_retained,
        })
    return {"mode": "dry-run", "counts": dict(counts), "tenants": tenants}


async def apply(db) -> dict:
    report = {"mode": "apply", "tenants": 0, "connections": 0, "skipped": 0, "collisions": 0}
    async for settings in db.tenant_settings.find({}):
        specs, _ = _connection_specs(settings)
        if not specs:
            await db.tenant_settings.update_one(
                {"_id": settings["_id"]}, {"$unset": {field: "" for field in LEGACY_CONNECTION_FIELDS}}
            )
            report["tenants"] += 1
            report["skipped"] += 1
            continue
        now = datetime.now(timezone.utc)
        collision = False
        for spec in specs:
            spec["migration_owner"] = MIGRATION_OWNER
            spec["updated_at"] = now
            spec["created_at"] = now
            try:
                await db.tenant_llm_connections.update_one(
                    {
                        "tenant_id": spec["tenant_id"],
                        "slug": spec["slug"],
                        "migration_owner": MIGRATION_OWNER,
                    },
                    {"$setOnInsert": {"created_at": now}, "$set": {k: v for k, v in spec.items() if k not in ("created_at",)}},
                    upsert=True,
                )
            except DuplicateKeyError:
                collision = True
                report["collisions"] += 1
                break
        if collision:
            report["tenants"] += 1
            continue
        await db.tenant_settings.update_one(
            {"_id": settings["_id"]}, {"$unset": {field: "" for field in LEGACY_FIELDS}}
        )
        report["tenants"] += 1
        report["connections"] += len(specs)
    return report


async def _main() -> None:
    from dotenv import load_dotenv
    load_dotenv()
    client = AsyncIOMotorClient(os.environ["MONGODB_URI"], serverSelectionTimeoutMS=30000)
    try:
        db = client[os.getenv("MONGODB_DATABASE", "synaps")]
        result = await preview(db)
        print(json.dumps(result, default=str, indent=2))
    finally:
        client.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Preview tenant LLM connection backfill")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    if not args.dry_run:
        parser.error("preview requires --dry-run; apply with python -m config.migrate upgrade")
    asyncio.run(_main())


if __name__ == "__main__":
    main()
