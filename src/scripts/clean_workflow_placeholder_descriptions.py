"""Remove the placeholder descriptions that seed data left on some workflows.

A matched workflow has a short description starting with the seed's ticket prefix or a long
description holding the seed's placeholder paragraph. Both show in the workflow picker and
match ordinary search words.

Dry run by default: it lists what it would change. --apply first saves every matched
document whole to a JSON backup, then rewrites only short_description, long_description and
description; a workflow whose descriptions changed after the script read them is left alone.
--restore puts those three fields back from such a backup, leaving alone a workflow whose
descriptions are no longer the ones the cleanup wrote.

Usage:
    python -m scripts.clean_workflow_placeholder_descriptions
    python -m scripts.clean_workflow_placeholder_descriptions --apply --backup-dir /path/to/keep
    python -m scripts.clean_workflow_placeholder_descriptions --restore BACKUP.json
"""

from __future__ import annotations

import argparse
import asyncio
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from bson import json_util
from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo.errors import (
    ConfigurationError,
    OperationFailure,
    ServerSelectionTimeoutError,
)

LOG = "[CLEAN_WORKFLOW_PLACEHOLDERS]"
SHORT_PREFIX = "[AppFactory-178] "
LONG_MARKER = "This longer text is for detail/form views"
DESCRIPTION_FIELDS = ("short_description", "long_description", "description")


def has_placeholder(doc: dict) -> bool:
    short, long_text = doc.get("short_description"), doc.get("long_description")
    return (isinstance(short, str) and short.startswith(SHORT_PREFIX)) or (
        isinstance(long_text, str) and LONG_MARKER in long_text
    )


def cleaned_descriptions(doc: dict) -> dict[str, str]:
    short = str(doc.get("short_description") or "").removeprefix(SHORT_PREFIX).strip()
    if short in (
        str(doc.get("name") or "").strip(),
        str(doc.get("display_name") or "").strip(),
    ):
        short = ""
    # The legacy description mirrors the short one, as a save from the UI does.
    return {"short_description": short, "long_description": "", "description": short}


async def _placeholder_workflows(collection) -> tuple[int, list[dict]]:
    scanned, matched = 0, []
    async for doc in collection.find({}):
        scanned += 1
        if has_placeholder(doc):
            matched.append(doc)
    return scanned, matched


def _write_backup(docs: list[dict], backup_dir: Path, database_name: str) -> Path:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    path = (
        Path(backup_dir)
        / f"workflow-placeholder-descriptions-{database_name}-{stamp}.json"
    )
    with path.open("x", encoding="utf-8") as fh:
        fh.write(
            json_util.dumps(
                docs,
                json_options=json_util.CANONICAL_JSON_OPTIONS,
                ensure_ascii=False,
                indent=2,
            )
        )
    return path


async def run_cleanup(
    collection, *, apply: bool, backup_dir: Path, database_name: str
) -> dict[str, Any]:
    scanned, matched = await _placeholder_workflows(collection)
    print(
        f"{LOG} mode={'APPLY' if apply else 'DRY-RUN'} db={database_name} scanned={scanned} matched={len(matched)}"
    )
    for doc in matched:
        after = cleaned_descriptions(doc)
        print(
            f"{LOG} _id={doc['_id']} tenant={doc.get('tenant_id')} name={doc.get('name')} "
            f"short={doc.get('short_description')!r} -> {after['short_description']!r} "
            f"long={len(str(doc.get('long_description') or ''))} chars -> 0"
        )
    report: dict[str, Any] = {
        "scanned": scanned,
        "matched": len(matched),
        "changed": 0,
        "skipped": 0,
        "left": len(matched),
        "backup": None,
    }
    if not apply:
        print(
            f"{LOG} No changes written. Run with --apply to back up and clean the matched workflows."
        )
        return report
    if not matched:
        return report

    report["backup"] = _write_backup(matched, backup_dir, database_name)
    print(f"{LOG} backup={report['backup']} documents={len(matched)}")
    for doc in matched:
        unchanged_since_read = {
            "_id": doc["_id"],
            **{field: doc.get(field) for field in DESCRIPTION_FIELDS},
        }
        result = await collection.update_one(
            unchanged_since_read, {"$set": cleaned_descriptions(doc)}
        )
        if result.matched_count:
            report["changed"] += 1
        else:
            report["skipped"] += 1
            print(
                f"{LOG} skipped _id={doc['_id']} — its descriptions changed after the script read them"
            )
    _, left = await _placeholder_workflows(collection)
    report["left"] = len(left)
    print(
        f"{LOG} changed={report['changed']} skipped={report['skipped']} left={report['left']}"
    )
    return report


async def restore_backup(collection, backup: Path) -> int:
    docs = json_util.loads(Path(backup).read_text(encoding="utf-8"))
    restored = 0
    for doc in docs:
        update: dict[str, Any] = {}
        present = {field: doc[field] for field in DESCRIPTION_FIELDS if field in doc}
        missing = {field: "" for field in DESCRIPTION_FIELDS if field not in doc}
        if present:
            update["$set"] = present
        if missing:
            update["$unset"] = missing
        still_as_cleaned = {"_id": doc["_id"], **cleaned_descriptions(doc)}
        result = await collection.update_one(still_as_cleaned, update)
        if result.matched_count:
            restored += 1
        else:
            print(
                f"{LOG} skipped _id={doc['_id']} — its descriptions differ from what the cleanup wrote"
            )
    print(
        f"{LOG} restored={restored} skipped={len(docs) - restored} of {len(docs)} from {backup}"
    )
    return restored


def _uri_database(client) -> Optional[str]:
    try:
        return client.get_default_database().name
    except ConfigurationError:
        return None


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Remove placeholder workflow descriptions left by seed data."
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--apply",
        action="store_true",
        help="Back up the matched workflows, then clean them.",
    )
    mode.add_argument(
        "--restore",
        metavar="BACKUP",
        help="Put the three description fields back from a backup.",
    )
    parser.add_argument(
        "--backup-dir",
        default=".",
        help="Where --apply writes its backup (default: current directory).",
    )
    return parser.parse_args()


async def main() -> None:
    load_dotenv()
    args = _parse_args()
    client = AsyncIOMotorClient(
        os.getenv("MONGODB_URI", "mongodb://localhost:27017"),
        serverSelectionTimeoutMS=5000,
    )
    try:
        database_name = os.getenv("MONGODB_DATABASE") or _uri_database(client)
        if not database_name:
            raise SystemExit(
                f"{LOG} no database named: set MONGODB_DATABASE or put it in MONGODB_URI. The real one is "
                "`synaps`; a wrong guess would scan an empty database and report a false clean."
            )
        collection = client[database_name]["workflow_definitions"]
        if args.restore:
            await restore_backup(collection, Path(args.restore))
            return
        report = await run_cleanup(
            collection,
            apply=args.apply,
            backup_dir=Path(args.backup_dir),
            database_name=database_name,
        )
        if args.apply and report["left"]:
            raise SystemExit(
                f"{LOG} {report['left']} workflow(s) still carry a placeholder; run again after checking them."
            )
    except ServerSelectionTimeoutError:
        print(f"{LOG} MongoDB is unreachable. Check MONGODB_URI/network/VPN.")
        raise
    except OperationFailure:
        print(f"{LOG} MongoDB authorization failed. Check credentials/roles.")
        raise
    finally:
        client.close()


if __name__ == "__main__":
    asyncio.run(main())
