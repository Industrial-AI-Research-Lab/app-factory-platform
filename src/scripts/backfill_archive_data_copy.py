"""
Backfill clean tool-data copies for tool_spill archive_refs that lack a mark
(spills from before clean copies existed, or a failed background copy).

Walks locator records in THIS database only — not a bucket prefix listing
(the bucket is shared across stands). Dry-run by default; write with --apply.

Usage:
    python -m scripts.backfill_archive_data_copy
    python -m scripts.backfill_archive_data_copy --apply
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient

from storage.archive_store import ArchiveStore, clean_data_copy_plan


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Backfill clean data copies for tool-spill archive refs.",
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Write copies and marks. If omitted, dry-run only.",
    )
    return parser.parse_args()


async def _read_blob(store: ArchiveStore, object_key: str) -> Optional[bytes]:
    chunks = await store.open_blob_stream(object_key)
    if chunks is None:
        return None
    parts: List[bytes] = []
    async for chunk in chunks:
        parts.append(chunk)
    return b"".join(parts)


async def main() -> None:
    load_dotenv()
    args = _parse_args()
    mode = "APPLY" if args.apply else "DRY-RUN"

    mongodb_uri = os.getenv("MONGODB_URI", "mongodb://localhost:27017")
    database_name = os.getenv("MONGODB_DATABASE", "synaps")
    client = AsyncIOMotorClient(mongodb_uri, serverSelectionTimeoutMS=5000)
    db = client[database_name]
    refs = db["archive_refs"]

    class _Backend:
        def __init__(self, database):
            self.db = database

    store = ArchiveStore.from_env(_Backend(db))
    if not store.is_configured():
        print("[BACKFILL_DATA_COPY] object storage not configured — abort")
        return

    query: Dict[str, Any] = {
        "source.kind": "tool_spill",
        "$or": [
            {"data_copy": {"$exists": False}},
            {"data_copy": None},
            {"data_copy.object_key": {"$exists": False}},
        ],
    }
    total = await refs.count_documents(query)
    print(f"[BACKFILL_DATA_COPY] mode={mode} db={database_name} candidates={total}")

    would_write = 0
    skipped_no_data = 0
    skipped_missing_blob = 0
    written = 0
    failed = 0

    cursor = refs.find(query).batch_size(20)
    async for record in cursor:
        ref_id = record.get("_id")
        object_key = record.get("object_key")
        if not object_key:
            skipped_missing_blob += 1
            print(f"[BACKFILL_DATA_COPY] skip={ref_id} reason=no_object_key")
            continue
        raw = await _read_blob(store, object_key)
        if raw is None:
            skipped_missing_blob += 1
            print(f"[BACKFILL_DATA_COPY] skip={ref_id} reason=blob_gone")
            continue
        try:
            wrapper = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError, ValueError):
            skipped_no_data += 1
            print(f"[BACKFILL_DATA_COPY] skip={ref_id} reason=unparseable")
            continue
        if not isinstance(wrapper, dict) or clean_data_copy_plan(wrapper.get("data")) is None:
            skipped_no_data += 1
            print(f"[BACKFILL_DATA_COPY] skip={ref_id} reason=no_data")
            continue

        would_write += 1
        if not args.apply:
            print(f"[BACKFILL_DATA_COPY] would_write={ref_id}")
            continue
        try:
            data_copy = await store.write_clean_data_copy_from_raw(record, raw)
        except Exception as exc:
            failed += 1
            print(f"[BACKFILL_DATA_COPY] fail={ref_id} err={exc}")
            continue
        if data_copy is None:
            failed += 1
            print(f"[BACKFILL_DATA_COPY] fail={ref_id} reason=mark_or_empty")
            continue
        written += 1
        print(
            f"[BACKFILL_DATA_COPY] wrote={ref_id} format={data_copy.get('format')} "
            f"bytes={data_copy.get('size_bytes')}"
        )

    print(
        f"[BACKFILL_DATA_COPY] done mode={mode} candidates={total} "
        f"would_write={would_write} written={written} "
        f"skipped_no_data={skipped_no_data} skipped_missing_blob={skipped_missing_blob} "
        f"failed={failed}"
    )
    client.close()


if __name__ == "__main__":
    asyncio.run(main())
