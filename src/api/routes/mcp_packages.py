"""MCP ZIP upload, Docker build, and built-image gallery.

Mounted under ``/api/configurations/mcp-tools/mcp-packages``.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from api.auth.middleware import require_role
from api.auth.tenant_context import TenantContext, get_tenant_context
from api.deps import get_storage
from schemas.mcp_package_schemas import (
    DockerfileCandidateResponse,
    McpBuiltImageItem,
    McpBuiltImageListResponse,
    McpPackageAnalyzeResponse,
    McpPackageAutofill,
    McpPackageBuildRequest,
    McpPackageBuildResponse,
    McpPackageBuildStatusResponse,
    McpPackageUploadResponse,
    PreflightIssueResponse,
)
from tools.mcp_dockerfile_finder import autofill_from_candidates, find_dockerfile_candidates
from tools.mcp_dockerfile_preflight import scan_archive_warnings
from tools.mcp_delete_lease_heartbeat import McpDeleteLeaseHeartbeat, McpDeleteLeaseLost
from tools.mcp_zip_build_policy import (
    assert_dockerfile_allowed_for_build,
    assert_dockerfile_in_package,
    normalize_endpoint_path,
    normalize_zip_build_mode,
    package_blocks_new_upload,
    package_build_in_flight,
    package_rebuild_blocked,
    validate_container_port_for_mode,
)
from tools.mcp_image_build_service import mcp_image_tag
from tools.mcp_package_storage import (
    assert_built_image_tag_for_tenant,
    assert_wizard_built_image_doc,
    claim_mcp_built_image_deletion,
    claim_mcp_package_build_job,
    claim_mcp_package_deletion,
    delete_built_image_doc,
    detail_after_build_gate_refusal,
    get_built_image_doc,
    get_package_meta,
    image_tag_in_use,
    list_built_image_docs,
    new_upload_id,
    save_built_image_doc,
    save_package_doc_unless_build_in_flight,
    update_package_meta_if_upload,
    release_mcp_package_deletion,
    release_mcp_built_image_deletion,
)
from tools.mcp_wizard_cleanup import cleanup_after_image_delete
from tools.mcp_tool_ids import McpSegmentIdError
from tools.mcp_zip_pipeline import (
    mark_zip_package_job_failed as _mark_zip_package_job_failed,
    package_lock as _package_lock,
    run_mcp_zip_build_job as _run_build_job,
)
from tools.mcp_zip_service import (
    McpZipError,
    cleanup_prior_upload_extract,
    extract_mcp_zip,
    normalize_zip_import_server_id,
    read_upload_bounded,
    suggest_server_id_from_zip_filename,
    upload_extract_dir,
)

logger = logging.getLogger(__name__)


def _storage_or_fail():
    storage = get_storage()
    if not storage:
        raise HTTPException(status_code=500, detail="Storage not initialized")
    return storage


def _effective_tenant(ctx: TenantContext) -> str:
    return ctx.tenant_id or "__root__"


def _resolve_server_id(body_server: Optional[str], pkg: dict, fallback: str) -> str:
    raw = (body_server or pkg.get("server_id") or fallback or "").strip()
    try:
        return normalize_zip_import_server_id(raw)
    except McpSegmentIdError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


async def _get_pkg_for_upload(
    storage,
    ctx: TenantContext,
    upload_id: str,
    *,
    server_id: Optional[str] = None,
) -> tuple[str, str, dict]:
    tenant = _effective_tenant(ctx)
    if server_id:
        sid = _resolve_server_id(server_id, {}, server_id)
        pkg = await get_package_meta(storage, tenant, sid)
        if not pkg or pkg.get("upload_id") != upload_id:
            raise HTTPException(status_code=404, detail="Package upload not found")
        return tenant, sid, pkg
    from storage.mcp_wizard_storage import list_packages

    docs = await list_packages(storage, None if ctx.is_root else tenant)
    for doc in docs:
        if ctx.is_root or doc.get("tenant_id") in (tenant, "__system__", None):
            pkg = {key: value for key, value in doc.items() if key not in {"_id", "tenant_id", "server_id", "record_type"}}
            if pkg.get("upload_id") == upload_id:
                doc_tenant = str(doc.get("tenant_id") or "__root__")
                return doc_tenant, str(doc.get("server_id") or ""), pkg
    raise HTTPException(status_code=404, detail="Package upload not found")


def register_mcp_package_routes(mcp_router: APIRouter) -> None:
    """Attach MCP package routes to the existing MCP tools router."""

    @mcp_router.post(
        "/mcp-packages/upload",
        response_model=McpPackageUploadResponse,
        status_code=201,
    )
    async def upload_mcp_package(
        file: UploadFile = File(...),
        server_id: Optional[str] = None,
        _admin: dict = Depends(require_role("tenant_admin")),
        ctx: TenantContext = Depends(get_tenant_context),
    ):
        storage = _storage_or_fail()
        tenant = _effective_tenant(ctx)
        if not file.filename or not str(file.filename).lower().endswith(".zip"):
            raise HTTPException(status_code=400, detail="Only .zip archives are supported")
        upload_id = new_upload_id()
        sid = _resolve_server_id(
            server_id,
            {},
            suggest_server_id_from_zip_filename(file.filename or ""),
        )
        async with _package_lock(tenant, sid):
            existing = await get_package_meta(storage, tenant, sid) or {}
            if package_blocks_new_upload(existing.get("status")):
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "Cannot upload a new ZIP while a build or smoke job is in progress "
                        "for this server (including image_ready)"
                    ),
                )
            old_extract_path = str(existing.get("extract_path") or "").strip() or None
            try:
                content = await read_upload_bounded(file)
            except McpZipError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            size = len(content)
            try:
                await asyncio.to_thread(
                    extract_mcp_zip,
                    BytesIO(content),
                    tenant_id=tenant,
                    upload_id=upload_id,
                    zip_filename=file.filename,
                    declared_size=size,
                )
            except McpZipError as exc:
                logger.warning("[MCP_ZIP] tenant=%s upload rejected: %s", tenant, exc)
                cleanup_prior_upload_extract(str(upload_extract_dir(tenant, upload_id)))
                raise HTTPException(status_code=400, detail=str(exc)) from exc

            extract_path = str(upload_extract_dir(tenant, upload_id))
            pkg_meta = {
                "record_type": "mcp_package",
                "upload_id": upload_id,
                "status": "uploaded",
                "zip_filename": file.filename,
                "extract_path": extract_path,
                "server_id": sid,
                "dockerfile_candidates": [],
                "build_log": "",
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
            saved = await save_package_doc_unless_build_in_flight(
                storage, tenant, sid, pkg_meta, actor_id=ctx.user_id
            )
            if not saved:
                cleanup_prior_upload_extract(extract_path)
                held = await get_package_meta(storage, tenant, sid) or {}
                raise HTTPException(
                    status_code=409,
                    detail=detail_after_build_gate_refusal(
                        held,
                        build_in_progress_detail=(
                            "Cannot upload a new ZIP while a build or smoke job is in progress "
                            "for this server (including image_ready)"
                        ),
                    ),
                )
            if old_extract_path and old_extract_path != extract_path:
                cleanup_prior_upload_extract(old_extract_path)
        return McpPackageUploadResponse(
            upload_id=upload_id,
            server_id=sid,
            status="uploaded",
        )

    @mcp_router.post(
        "/mcp-packages/{upload_id}/analyze",
        response_model=McpPackageAnalyzeResponse,
    )
    async def analyze_mcp_package(
        upload_id: str,
        server_id: Optional[str] = None,
        _admin: dict = Depends(require_role("tenant_admin")),
        ctx: TenantContext = Depends(get_tenant_context),
    ):
        storage = _storage_or_fail()
        tenant, sid, pkg = await _get_pkg_for_upload(storage, ctx, upload_id, server_id=server_id)
        async with _package_lock(tenant, sid):
            tenant, sid, pkg = await _get_pkg_for_upload(storage, ctx, upload_id, server_id=sid)
            if package_build_in_flight(pkg.get("status")):
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "Cannot analyze while a build or smoke job is in progress "
                        "for this server (including image_ready)"
                    ),
                )
            extract_path = Path(str(pkg.get("extract_path") or ""))
            candidates = await asyncio.to_thread(find_dockerfile_candidates, extract_path)
            cand_dicts = [c.to_dict() for c in candidates]
            tag = mcp_image_tag(tenant, sid, upload_id)
            autofill = autofill_from_candidates(sid, candidates, image_tag=tag)
            analyzed = await update_package_meta_if_upload(
                storage,
                tenant,
                sid,
                upload_id,
                {
                    "status": "analyzed",
                    "dockerfile_candidates": cand_dicts,
                    "server_id": sid,
                },
                actor_id=ctx.user_id,
            )
            if not analyzed:
                held = await get_package_meta(storage, tenant, sid) or {}
                raise HTTPException(
                    status_code=409,
                    detail=detail_after_build_gate_refusal(
                        held,
                        build_in_progress_detail=(
                            "A build or smoke test is already in progress for this package"
                        ),
                        expected_upload_id=upload_id,
                    ),
                )
        archive_warnings = [
            PreflightIssueResponse(**i.to_dict())
            for i in await asyncio.to_thread(scan_archive_warnings, extract_path)
        ]

        def _candidate_response(raw: dict) -> DockerfileCandidateResponse:
            issues = raw.get("preflight_issues") or []
            return DockerfileCandidateResponse(
                **{
                    **raw,
                    "preflight_issues": [PreflightIssueResponse(**x) for x in issues],
                }
            )

        return McpPackageAnalyzeResponse(
            upload_id=upload_id,
            server_id=sid,
            status="analyzed",
            candidates=[_candidate_response(c) for c in cand_dicts],
            autofill=McpPackageAutofill(**autofill),
            archive_warnings=archive_warnings,
        )

    @mcp_router.post(
        "/mcp-packages/{upload_id}/build",
        response_model=McpPackageBuildResponse,
    )
    async def build_mcp_package(
        upload_id: str,
        body: McpPackageBuildRequest,
        _admin: dict = Depends(require_role("tenant_admin")),
        ctx: TenantContext = Depends(get_tenant_context),
    ):
        storage = _storage_or_fail()
        tenant = _effective_tenant(ctx)
        sid = _resolve_server_id(body.server_id, {}, body.server_id)
        tenant, sid, pkg = await _get_pkg_for_upload(storage, ctx, upload_id, server_id=sid)
        extract_path = Path(str(pkg.get("extract_path") or ""))
        known = pkg.get("dockerfile_candidates")
        known_list = known if isinstance(known, list) else None
        assert_dockerfile_in_package(
            extract_path,
            body.dockerfile_relative_path,
            known_candidates=known_list,
        )
        assert_dockerfile_allowed_for_build(extract_path, body.dockerfile_relative_path)
        run_mode = normalize_zip_build_mode(body.mode)
        listen_port = validate_container_port_for_mode(run_mode, body.container_port)
        endpoint_path = normalize_endpoint_path(body.endpoint_path)
        job_id = new_upload_id()[:12]
        image_tag = mcp_image_tag(tenant, sid, upload_id)
        async with _package_lock(tenant, sid):
            fresh = await get_package_meta(storage, tenant, sid) or {}
            if fresh.get("upload_id") and str(fresh.get("upload_id")) != upload_id:
                logger.warning(
                    "[MCP_BUILD] upload_id mismatch under lock req=%s fresh=%s tenant=%s server=%s",
                    upload_id,
                    fresh.get("upload_id"),
                    tenant,
                    sid,
                )
            if package_rebuild_blocked(fresh.get("status"), force_rebuild=body.force_rebuild):
                if package_build_in_flight(fresh.get("status")):
                    detail = "A build or smoke test is already in progress for this package"
                elif body.force_rebuild:
                    detail = "force_rebuild only applies when package status is ready"
                else:
                    detail = (
                        "Package is already ready; set force_rebuild=true to run build and smoke again"
                    )
                raise HTTPException(status_code=409, detail=detail)
        claimed = await claim_mcp_package_build_job(
            storage,
            tenant,
            sid,
            upload_id,
            {
                "status": "building",
                "job_id": job_id,
                "image_tag": image_tag,
                "selected_dockerfile": body.dockerfile_relative_path,
                "build_log": "",
                "error": None,
            },
            force_rebuild=body.force_rebuild,
            actor_id=ctx.user_id,
        )
        if not claimed:
            held = await get_package_meta(storage, tenant, sid) or {}
            raise HTTPException(
                status_code=409,
                detail=detail_after_build_gate_refusal(
                    held,
                    build_in_progress_detail=(
                        "A build or smoke test is already in progress for this package"
                    ),
                    expected_upload_id=upload_id,
                ),
            )
        asyncio.create_task(
            _run_build_job(
                storage=storage,
                tenant_id=tenant,
                server_id=sid,
                upload_id=upload_id,
                job_id=job_id,
                dockerfile_relative_path=body.dockerfile_relative_path,
                container_port=listen_port,
                mode=run_mode,
                endpoint_path=endpoint_path,
            )
        )
        return McpPackageBuildResponse(
            upload_id=upload_id,
            job_id=job_id,
            image_tag=image_tag,
            status="building",
        )

    @mcp_router.get(
        "/mcp-packages/{upload_id}/build-status",
        response_model=McpPackageBuildStatusResponse,
    )
    async def mcp_package_build_status(
        upload_id: str,
        job_id: str,
        server_id: Optional[str] = None,
        _admin: dict = Depends(require_role("tenant_admin")),
        ctx: TenantContext = Depends(get_tenant_context),
    ):
        storage = _storage_or_fail()
        tenant, sid, pkg = await _get_pkg_for_upload(storage, ctx, upload_id, server_id=server_id)
        if str(pkg.get("job_id") or "") != job_id:
            raise HTTPException(status_code=404, detail="Build job not found")
        log_tail = str(pkg.get("build_log") or "")[-12000:]
        host_port = pkg.get("host_port")
        container_port = pkg.get("container_port")
        return McpPackageBuildStatusResponse(
            upload_id=upload_id,
            job_id=job_id,
            status=str(pkg.get("status") or "unknown"),
            phase=str(pkg.get("phase") or ""),
            log_tail=log_tail,
            image_tag=pkg.get("image_tag"),
            discover_tool_count=pkg.get("discover_tool_count"),
            container_port=int(container_port) if container_port is not None else None,
            host_port=int(host_port) if host_port is not None else None,
            error=pkg.get("error"),
        )

    @mcp_router.get("/mcp-built-images/", response_model=McpBuiltImageListResponse)
    async def list_mcp_built_images(
        _admin: dict = Depends(require_role("tenant_admin")),
        ctx: TenantContext = Depends(get_tenant_context),
    ):
        storage = _storage_or_fail()
        tid = None if ctx.is_root else _effective_tenant(ctx)
        docs = await list_built_image_docs(storage, tid)
        items: list[McpBuiltImageItem] = []
        for doc in docs:
            if not ctx.is_root and doc.get("tenant_id") not in (ctx.tenant_id, "__system__", None):
                continue
            try:
                img = assert_wizard_built_image_doc(doc)
            except HTTPException:
                continue
            tag = str(img.get("image_tag") or "")
            tenant_doc = str(doc.get("tenant_id") or "__root__")
            in_use = (
                await image_tag_in_use(storage, tenant_doc, tag, global_scope=True)
                if tag
                else False
            )
            items.append(
                McpBuiltImageItem(
                    id=str(doc.get("_id")),
                    image_tag=tag,
                    server_id=str(doc.get("server_id") or ""),
                    tenant_id=tenant_doc,
                    upload_id=img.get("upload_id"),
                    status=str(img.get("status") or ""),
                    created_at=img.get("created_at"),
                    in_use=in_use,
                    discover_tool_count=img.get("discover_tool_count"),
                )
            )
        items.sort(key=lambda x: x.created_at or "", reverse=True)
        return McpBuiltImageListResponse(images=items)

    @mcp_router.delete("/mcp-built-images/{doc_id}", status_code=204)
    async def delete_mcp_built_image(
        doc_id: str,
        _admin: dict = Depends(require_role("tenant_admin")),
        ctx: TenantContext = Depends(get_tenant_context),
    ):
        storage = _storage_or_fail()
        doc = await get_built_image_doc(storage, doc_id)
        if not doc:
            raise HTTPException(status_code=404, detail="Built image not found")
        if not ctx.is_root and doc.get("tenant_id") != ctx.tenant_id:
            raise HTTPException(status_code=404, detail="Built image not found")
        img = assert_wizard_built_image_doc(doc)
        tenant_doc = str(doc.get("tenant_id") or "__root__")
        server_id = str(doc.get("server_id") or "")
        image_upload_id = str(img.get("upload_id") or "").strip()
        package = await get_package_meta(storage, tenant_doc, server_id)
        package_upload_id = str((package or {}).get("upload_id") or "").strip()
        should_cleanup_package = bool(
            package and image_upload_id and package_upload_id == image_upload_id
        )
        reservation_id = uuid.uuid4().hex if should_cleanup_package else None
        if should_cleanup_package and not await claim_mcp_package_deletion(
            storage,
            tenant_doc,
            server_id,
            reservation_id=reservation_id,
        ):
            raise HTTPException(
                status_code=409,
                detail="Cannot delete a built image while its package build is in flight",
            )
        package_deleted = False
        image_deleted = False
        image_reservation_id = uuid.uuid4().hex
        image_reserved = False
        heartbeat: McpDeleteLeaseHeartbeat | None = None
        try:
            image_reserved = await claim_mcp_built_image_deletion(
                storage, doc_id, reservation_id=image_reservation_id
            )
            if not image_reserved:
                raise HTTPException(
                    status_code=409,
                    detail="Cannot delete a built image while a configuration write is in progress",
                )
            heartbeat = McpDeleteLeaseHeartbeat(
                storage=storage,
                tenant_id=tenant_doc,
                package_server_ids=[server_id] if reservation_id else [],
                package_reservation_id=reservation_id,
                image_doc_ids=[doc_id],
                image_reservation_id=image_reservation_id,
            )
            await heartbeat.start()
            await heartbeat.assert_healthy()
            tag = str(img.get("image_tag") or "").strip()
            if tag:
                assert_built_image_tag_for_tenant(tag, tenant_doc)
            if tag and await image_tag_in_use(storage, tenant_doc, tag, global_scope=True):
                raise HTTPException(
                    status_code=409,
                    detail=f"Image {tag} is referenced by one or more MCP tool configurations",
                )
            if tag:
                from sandbox.host_cli import run_host_cli

                await heartbeat.assert_healthy()
                rmi_res = await run_host_cli(["docker", "rmi", tag], timeout=120)
                rmi_code = int(rmi_res.get("exit_code", 1))
                rmi_err = (rmi_res.get("stderr") or rmi_res.get("stdout") or "").strip()
                if rmi_code != 0 and "No such image" not in rmi_err:
                    raise HTTPException(
                        status_code=409,
                        detail=f"docker rmi failed for {tag}: {rmi_err[:500]}",
                    )
            await heartbeat.assert_healthy()
            deleted = await delete_built_image_doc(storage, doc_id)
            image_deleted = deleted
            if deleted:
                cleanup_result = await cleanup_after_image_delete(
                    storage,
                    tenant_id=tenant_doc,
                    server_id=server_id,
                    deleted_upload_id=image_upload_id,
                    extract_cleanup=cleanup_prior_upload_extract,
                    package_deletion_reservation_id=reservation_id,
                )
                package_deleted = cleanup_result.package_deleted
        except McpDeleteLeaseLost as exc:
            raise HTTPException(
                status_code=409,
                detail="MCP image deletion lost its lease; retry the operation",
            ) from exc
        finally:
            if heartbeat is not None:
                await heartbeat.stop()
            if image_reserved and not image_deleted:
                await release_mcp_built_image_deletion(
                    storage, doc_id, reservation_id=image_reservation_id
                )
            if reservation_id and not package_deleted:
                await release_mcp_package_deletion(
                    storage,
                    tenant_doc,
                    server_id,
                    reservation_id=reservation_id,
                )

