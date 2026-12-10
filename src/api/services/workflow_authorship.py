"""Descriptors depend on who is viewing, so they are computed per response and never stored."""

from __future__ import annotations

from typing import Any, Mapping, Optional, Sequence

from api.auth.tenant_context import TenantContext

_SYSTEM_STAMPS = frozenset({"system", "__system__"})
_UNKNOWN = {"kind": "unknown"}
_SYSTEM = {"kind": "system"}
_PLATFORM_ADMIN = {"kind": "platform_admin"}


def author_display_for(
    stamp: Any,
    user: Optional[Mapping[str, Any]],
    *,
    viewer_is_root: bool,
    viewer_tenant_id: str,
) -> dict[str, Any]:
    if stamp is None or stamp == "":
        return dict(_UNKNOWN)
    stamp_s = str(stamp)
    if stamp_s in _SYSTEM_STAMPS:
        return dict(_SYSTEM)
    if user is None:
        return dict(_UNKNOWN)
    role = user.get("role")
    if not viewer_is_root and role == "root":
        return dict(_PLATFORM_ADMIN)
    if not viewer_is_root and user.get("tenant_id") != viewer_tenant_id:
        return dict(_UNKNOWN)
    return {"kind": "user", "name": user.get("name") or ""}


def _coerce_id(value: Any) -> Any:
    if value is not None and type(value).__name__ == "ObjectId":
        return str(value)
    return value


def _collect_author_ids(workflows: Sequence[Mapping[str, Any]]) -> list[str]:
    ids: set[str] = set()
    for wf in workflows:
        for key in ("created_by", "updated_by"):
            raw = wf.get(key)
            if raw is None or raw == "":
                continue
            stamp = str(raw)
            if stamp in _SYSTEM_STAMPS:
                continue
            ids.add(stamp)
    return sorted(ids)


async def attach_workflow_authorship(
    storage,
    workflows: Sequence[Mapping[str, Any]],
    ctx: TenantContext,
) -> list[dict[str, Any]]:
    """One batch users lookup for the whole response; returns shallow copies (storage untouched)."""
    docs = [dict(wf) for wf in workflows]
    author_ids = _collect_author_ids(docs)
    users = await storage.get_users_by_ids(author_ids) if author_ids else {}
    viewer_is_root = ctx.is_root
    viewer_tenant_id = ctx.tenant_id or ""
    for wf in docs:
        for key in ("created_by", "updated_by"):
            if key in wf:
                wf[key] = _coerce_id(wf.get(key))
        created_by = wf.get("created_by")
        updated_by = wf.get("updated_by")
        wf["created_by_display"] = author_display_for(
            created_by,
            users.get(str(created_by)) if created_by is not None else None,
            viewer_is_root=viewer_is_root,
            viewer_tenant_id=viewer_tenant_id,
        )
        wf["updated_by_display"] = author_display_for(
            updated_by,
            users.get(str(updated_by)) if updated_by is not None else None,
            viewer_is_root=viewer_is_root,
            viewer_tenant_id=viewer_tenant_id,
        )
    return docs
