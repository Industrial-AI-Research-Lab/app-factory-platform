"""Read-only audit: find leftover "AppFactory" brand mentions in config collections.

Scans description-ish free-text fields in the small, curated *configuration*
collections (workflow_definitions, agent_configurations, tool_configurations)
for AppFactory / AppFactory / AppFactory mentions left over in production data
from before the AppFactory rebrand. Never writes anything: the frontend
rebrand is presentation-only, so cleaning up these fields at rest is a
separate, deliberately out-of-scope data change — this report is only input
for whoever does that later.

Deliberately excludes collections holding real user/agent history (projects,
messages, events, tasks, file_artifacts, ...): rewriting those would alter the
historical record of real conversations, which is exactly what maskBrand() at
the UI render boundary was built to avoid needing to do.

Usage:
    python -m scripts.audit_workflow_brand_mentions
    python -m scripts.audit_workflow_brand_mentions --collection agent_configurations
    python -m scripts.audit_workflow_brand_mentions --tenant __root__
    python -m scripts.audit_workflow_brand_mentions --out /tmp/report.json
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
from typing import Any, Iterator

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo.errors import OperationFailure, ServerSelectionTimeoutError

# Mirrors src/ui/src/utils/brand.js BRAND_RE / TICKET_KEY_RE exactly (incl.
# the alnum-only boundary, not \b, so this also catches a mention glued to a
# snake_case identifier), so a mention this audit flags is exactly one
# maskBrand() would mask in the UI.
BRAND_RE = re.compile(r"(?<![A-Za-z0-9])(?:AppFactory|AppFactory|AppFactory)(?![A-Za-z0-9])", re.IGNORECASE)
TICKET_KEY_RE = re.compile(r"\bAppFactory-\d+\b")

# Field surface per collection. "top": plain string fields on the document.
# "arrays": array field -> subfields to check on each dict item in it.
#
# Deliberately excluded, even though they're strings: nodes[].agent_type
# (exact-match dispatch key for agent_selection="direct", workflow_engine.py
# ~750/825 — rewriting it breaks agent resolution), edges[].condition
# (exact-match branch selector, workflow_engine.py ~2071/2175 — e.g.
# `edge.get("condition") == "rejected"`), and nodes[].task_type (mostly free
# text for LLM auction bidding, but auction.py:142 exact-matches "coding"/"qa"
# so it is not purely descriptive either). These are identifiers/routing
# keys, not prose — same class of thing as a workflow's `id`, never masked.
# tool_configurations.schema/parameters is excluded too — it's a JSON schema,
# not prose, and would need a recursive walk to check safely.
COLLECTION_SPECS: dict[str, dict[str, Any]] = {
    # `name` excluded: it's the wire identity, not a display label.
    # get_workflow_definition() falls back to {"tenant_id", "name"} lookup
    # when the id isn't a storage _id, and save_workflow_definition() upserts
    # by (tenant_id, name) (mongo_backend.py) — renaming it here breaks
    # resolution for any caller still using the old name.
    #
    # `display_name` included: workflow_definitions.py PUT stores a rename as
    # display_name (not name) whenever the new name isn't wire-id-valid — the
    # exact free-text-label case most likely to still carry old brand wording.
    #
    # nodes[].interaction_schema / nodes[].output_schema excluded: JSON-Schema
    # dicts (form definitions for approval/execution UI), not prose — same
    # class of thing as tool_configurations.schema below, would need a
    # recursive walk to check the title/description keys inside them safely.
    "workflow_definitions": {
        "top": ("display_name", "description", "short_description", "long_description"),
        "arrays": {
            "nodes": ("description", "label", "phase_label"),
            "prompts": ("name", "text"),
        },
    },
    # `name` excluded: same reason — it's the agent's wire identity (matched
    # against nodes[].agent_type for direct selection, and delegation target
    # lists), not a display label.
    #
    # `system_prompt` excluded: it's live instructions injected straight into
    # the LLM system message (generic_agent.py), not a display label —
    # rewriting it would change agent behavior, not just what's shown.
    "agent_configurations": {
        "top": ("display_name", "description", "short_description", "long_description"),
        "arrays": {},
    },
    # `name` excluded: validated as a wire tool name (_validate_wire_tool_name
    # / _validate_mcp_rpc_name in configuration_schemas.py) and referenced by
    # agent_configurations.allowed_tools/allowed_mcp_tools — not a label.
    "tool_configurations": {
        "top": ("description", "short_description", "long_description"),
        "arrays": {},
    },
}

DEFAULT_OUT = os.path.join(
    os.path.dirname(__file__), "..", "..", "audit_workflow_brand_mentions.json"
)


def find_brand_mentions(text: Any) -> list[str]:
    """Brand-name matches in `text`, excluding ticket keys like AppFactory-312."""
    if not isinstance(text, str) or not text:
        return []
    matches: list[str] = []
    cursor = 0
    for ticket_match in TICKET_KEY_RE.finditer(text):
        matches.extend(m.group(0) for m in BRAND_RE.finditer(text, cursor, ticket_match.start()))
        cursor = ticket_match.end()
    matches.extend(m.group(0) for m in BRAND_RE.finditer(text, cursor))
    return matches


def _iter_field_paths(doc: dict, spec: dict[str, Any]) -> Iterator[tuple[str, Any]]:
    for field in spec.get("top", ()):
        yield field, doc.get(field)

    for array_field, subfields in spec.get("arrays", {}).items():
        for idx, item in enumerate(doc.get(array_field) or []):
            if not isinstance(item, dict):
                continue
            for field in subfields:
                yield f"{array_field}[{idx}].{field}", item.get(field)


def scan_document(doc: dict, spec: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Field-path -> {matches, text} for every field with a brand mention."""
    hits: dict[str, dict[str, Any]] = {}
    for field_path, value in _iter_field_paths(doc, spec):
        mentions = find_brand_mentions(value)
        if mentions:
            hits[field_path] = {"mentions": mentions, "text": value}
    return hits


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Audit config collections for leftover AppFactory brand mentions (read-only).",
    )
    parser.add_argument(
        "--collection",
        choices=(*COLLECTION_SPECS.keys(), "all"),
        default="all",
        help="Which config collection to scan (default: all of them).",
    )
    parser.add_argument("--tenant", default=None, help="Restrict to one tenant_id.")
    parser.add_argument(
        "--out",
        default=DEFAULT_OUT,
        help="Path to write the JSON report to (default: repo-root audit_workflow_brand_mentions.json).",
    )
    return parser.parse_args()


async def audit_collection(db, collection_name: str, spec: dict[str, Any], query: dict[str, Any]) -> list[dict[str, Any]]:
    report: list[dict[str, Any]] = []
    scanned = 0
    field_hit_counts: dict[str, int] = {}

    async for doc in db[collection_name].find(query):
        scanned += 1
        hits = scan_document(doc, spec)
        if not hits:
            continue

        for field_path in hits:
            base_field = field_path.split("[")[0].split(".")[-1] if "." in field_path else field_path
            field_hit_counts[base_field] = field_hit_counts.get(base_field, 0) + 1

        report.append(
            {
                "collection": collection_name,
                "_id": str(doc.get("_id")),
                "tenant_id": doc.get("tenant_id"),
                "name": doc.get("name"),
                "fields": hits,
            }
        )
        mention_summary = ", ".join(f"{path} ({len(info['mentions'])}x)" for path, info in hits.items())
        print(f"[AUDIT] hit collection={collection_name} _id={doc.get('_id')} tenant={doc.get('tenant_id')} fields={mention_summary}")

    print(f"[AUDIT] {collection_name}: scanned={scanned} docs, {len(report)} with brand mentions")
    if field_hit_counts:
        print(f"[AUDIT] {collection_name}: by field: {field_hit_counts}")
    return report


async def main() -> None:
    load_dotenv()
    args = _parse_args()

    mongodb_uri = os.getenv("MONGODB_URI", "mongodb://localhost:27017")
    database_name = os.getenv("MONGODB_DATABASE")
    if not database_name:
        raise SystemExit(
            "[AUDIT] MONGODB_DATABASE is not set — refusing to guess. The real database "
            "is `synaps`, not `AppFactory` (see .env.example); a wrong guess would silently "
            "scan an empty database and report a false 'clean'."
        )
    client = AsyncIOMotorClient(mongodb_uri, serverSelectionTimeoutMS=5000)
    db = client[database_name]

    collections = list(COLLECTION_SPECS.keys()) if args.collection == "all" else [args.collection]
    print(f"[AUDIT] db={database_name} collections={collections} tenant={args.tenant or 'ALL'}")

    query: dict[str, Any] = {"tenant_id": args.tenant} if args.tenant else {}

    try:
        report: list[dict[str, Any]] = []
        for collection_name in collections:
            report.extend(await audit_collection(db, collection_name, COLLECTION_SPECS[collection_name], query))

        print(f"[AUDIT] TOTAL: {len(report)} document(s) with brand mentions across {len(collections)} collection(s)")

        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
        print(f"[AUDIT] report written to {os.path.abspath(args.out)}")

    except ServerSelectionTimeoutError:
        print("[AUDIT] MongoDB is unreachable. Check MONGODB_URI/network/VPN.")
        raise
    except OperationFailure:
        print("[AUDIT] MongoDB authorization failed. Check credentials/roles.")
        raise
    finally:
        client.close()


if __name__ == "__main__":
    asyncio.run(main())
