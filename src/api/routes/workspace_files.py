import logging
import posixpath
from typing import Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from api.auth.middleware import require_auth, user_for_token
from api.auth.tenant_context import TenantContext, get_tenant_context
from api.auth.tenant_guard import load_authorized_project
from api.auth.utils import create_link_token
from api.deps import get_container_manager
from api.routes.archive_download import attachment_disposition
from api.routes.file_attachments import _project_tenant_id
from api.routes.workspace_archive import list_project_attachments, project_archive
from sandbox.opensandbox.api import OpenSandboxError
from sandbox.opensandbox.manager import SandboxNotReadable, ViewsBusy
from sandbox.opensandbox.workspace_files import LISTING_LIMIT, WorkspacePathError
from storage.file_blob_store import FileBlobStore

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/projects", tags=["workspace-files"], dependencies=[Depends(require_auth)])
# For links the browser opens itself, which carry no Authorization header: each route
# checks the token in its link instead.
link_router = APIRouter(prefix="/api/projects", tags=["workspace-files"])

_ARCHIVE_LINK_SECONDS = 60
_SANDBOX_DID_NOT_ANSWER = "the project's sandbox did not answer; try again"
_SANDBOX_NOT_RUNNING = {"code": "sandbox_not_running", "message": "the project's sandbox is not running"}
_SAVED_FILES_BUSY = {
    "code": "saved_files_busy",
    "message": "the project's saved files are open too many times at once; try again in a moment",
}


def _manager():
    manager = get_container_manager()
    if manager is None:
        raise HTTPException(status_code=500, detail="Container manager not initialized")
    return manager


@router.get("/{project_id}/workspace/files")
async def list_workspace_files(
    project_id: str,
    saved: bool = False,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
):
    await load_authorized_project(project_id, tenant_ctx)
    try:
        files = await _manager().list_workspace_files(project_id, saved=saved)
    except ViewsBusy as exc:
        logger.info("[WORKSPACE_FILES] project_id=%s — saved listing refused: %s", project_id, exc)
        raise HTTPException(status_code=429, detail=_SAVED_FILES_BUSY)
    except OpenSandboxError as exc:
        logger.warning("[WORKSPACE_FILES] project_id=%s — listing failed: %s", project_id, exc)
        raise HTTPException(status_code=502, detail=_SANDBOX_DID_NOT_ANSWER)
    return {**files, "limit": LISTING_LIMIT}


@router.get("/{project_id}/workspace/files/content")
async def get_workspace_file(
    project_id: str,
    path: str = Query(..., description="The file's path relative to the sandbox workdir"),
    saved: bool = False,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
):
    await load_authorized_project(project_id, tenant_ctx)
    try:
        stream = await _manager().open_workspace_file(project_id, path, saved=saved)
    except WorkspacePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except FileNotFoundError:
        where = "saved files" if saved else "sandbox"
        raise HTTPException(status_code=404, detail=f"no such file in the project's {where}")
    except ViewsBusy as exc:
        logger.info("[WORKSPACE_FILES] project_id=%s — saved download refused: %s", project_id, exc)
        raise HTTPException(status_code=429, detail=_SAVED_FILES_BUSY)
    except SandboxNotReadable as exc:
        logger.info("[WORKSPACE_FILES] project_id=%s — download refused: %s", project_id, exc)
        raise HTTPException(status_code=409, detail=_SANDBOX_NOT_RUNNING)
    except OpenSandboxError as exc:
        logger.warning("[WORKSPACE_FILES] project_id=%s path=%r — download failed: %s", project_id, path, exc)
        raise HTTPException(status_code=502, detail=_SANDBOX_DID_NOT_ANSWER)

    async def chunks():
        try:
            async for chunk in stream.chunks:
                yield chunk
        finally:
            await stream.close()

    headers = {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": attachment_disposition(posixpath.basename(posixpath.normpath(path))),
    }
    if stream.size is not None:
        headers["Content-Length"] = str(stream.size)
    logger.info("[WORKSPACE_FILES] project_id=%s path=%r bytes=%s — download started", project_id, path, stream.size)
    return StreamingResponse(chunks(), headers=headers)


def _archive_scope(project_id: str) -> str:
    return f"workspace-archive:{project_id}"


@router.get("/{project_id}/workspace/archive/download-url")
async def workspace_archive_download_url(
    project_id: str,
    tenant_ctx: TenantContext = Depends(get_tenant_context),
):
    await load_authorized_project(project_id, tenant_ctx)
    token = create_link_token(tenant_ctx.user_id, _archive_scope(project_id), _ARCHIVE_LINK_SECONDS)
    return {
        # Without /api, like an attachment's download_url: the UI puts its API base in front.
        "url": f"/projects/{quote(project_id, safe='')}/workspace/archive?token={token}",
        "expires_in_seconds": _ARCHIVE_LINK_SECONDS,
    }


@link_router.get("/{project_id}/workspace/archive")
async def download_workspace_archive(project_id: str, token: Optional[str] = None):
    user = await user_for_token(token, "link", scope=_archive_scope(project_id))
    storage, db_project = await load_authorized_project(project_id, await get_tenant_context(user))
    attachments = await list_project_attachments(storage, _project_tenant_id(db_project), project_id)
    blobs = FileBlobStore.from_env()
    if attachments and not blobs.is_configured():
        raise HTTPException(status_code=503, detail="object storage is not configured")
    headers = {"Content-Disposition": attachment_disposition(f"{project_id}-files.zip")}
    try:
        tree = await _manager().open_workspace_tree(project_id)
    except ViewsBusy as exc:
        logger.info("[WORKSPACE_FILES] project_id=%s — archive refused: %s", project_id, exc)
        raise HTTPException(status_code=429, detail=_SAVED_FILES_BUSY)
    except SandboxNotReadable as exc:
        logger.info("[WORKSPACE_FILES] project_id=%s — archive refused: %s", project_id, exc)
        raise HTTPException(status_code=409, detail=_SANDBOX_NOT_RUNNING)
    except OpenSandboxError as exc:
        logger.warning("[WORKSPACE_FILES] project_id=%s — archive failed: %s", project_id, exc)
        raise HTTPException(status_code=502, detail=_SANDBOX_DID_NOT_ANSWER)
    logger.info(
        "[WORKSPACE_FILES] project_id=%s source=%s attachments=%d — archive started",
        project_id,
        tree.source if tree is not None else "none",
        len(attachments),
    )
    return StreamingResponse(
        project_archive(project_id, tree, attachments, blobs), media_type="application/zip", headers=headers
    )
