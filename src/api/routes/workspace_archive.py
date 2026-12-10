"""A project's files as one ZIP: the files of its working folder, then the files the user
and the agents attached in chat. Each file goes out as it is read."""

from __future__ import annotations

import asyncio
import logging
from contextlib import aclosing
from datetime import datetime
from typing import Any, AsyncIterator, Dict, List, Optional, Set

from api.routes.file_attachments import AGENT_ATTACHMENTS_FOLDER, USER_ATTACHMENTS_FOLDER
from sandbox.opensandbox.workspace_files import WorkspaceTree
from storage.attachment_source import ATTACHMENT_SOURCE_AGENT, attachment_source
from storage.file_attachment_store import FileAttachmentStore
from storage.file_blob_store import FileBlobStore
from utils.zip_stream import ZipStream

logger = logging.getLogger(__name__)

_ATTACHMENTS_PAGE = 500


async def list_project_attachments(storage: Any, tenant_id: str, project_id: str) -> List[Dict[str, Any]]:
    store = FileAttachmentStore(storage, FileBlobStore())
    rows: List[Dict[str, Any]] = []
    while True:
        page, more = await store.list_user_attachments(
            tenant_id=tenant_id, project_id=project_id, limit=_ATTACHMENTS_PAGE, skip=len(rows)
        )
        rows.extend(page)
        if not more or not page:
            return rows


async def project_archive(
    project_id: str,
    tree: Optional[WorkspaceTree],
    attachments: List[Dict[str, Any]],
    blobs: Any,
) -> AsyncIterator[bytes]:
    """The ZIP's bytes. A file gone by the time it is read is left out; any other failure
    stops the archive before its central directory, so that no reader takes it as whole.
    The tree is closed however the archive ends."""
    archive = ZipStream()
    names = _Names()
    counts = {"files": 0, "attachments": 0, "skipped": 0, "bytes": 0}
    source = tree.source if tree is not None else "none"
    try:
        if tree is not None:
            async with aclosing(tree.files()) as files:
                async for entry in files:
                    path = entry["path"]
                    stream = await tree.open(path)
                    if stream is None:
                        counts["skipped"] += 1
                        logger.info(
                            "[WORKSPACE_FILES] project_id=%s path=%r — left out of the archive: gone or no "
                            "longer a regular file",
                            project_id,
                            path,
                        )
                        continue
                    name = names.take(path.replace("\\", "_"))
                    async with aclosing(_entry(archive, name, stream, _parsed(entry.get("modified_at")))) as pieces:
                        async for piece in pieces:
                            counts["bytes"] += len(piece)
                            yield piece
                    counts["files"] += 1
        for row in attachments:
            stream = await blobs.open_blob_stream(str(row.get("object_key") or ""))
            if stream is None:
                counts["skipped"] += 1
                logger.info(
                    "[WORKSPACE_FILES] project_id=%s attachment=%s — left out of the archive: its object is gone",
                    project_id,
                    row.get("_id"),
                )
                continue
            name = names.take(f"{_attachment_folder(row)}/{_flat_name(row.get('filename'))}")
            modified = row.get("created_at") if isinstance(row.get("created_at"), datetime) else None
            async with aclosing(_entry(archive, name, stream, modified)) as pieces:
                async for piece in pieces:
                    counts["bytes"] += len(piece)
                    yield piece
            counts["attachments"] += 1
        for piece in archive.end():
            counts["bytes"] += len(piece)
            yield piece
    except BaseException as exc:
        logger.warning(
            "[WORKSPACE_FILES] project_id=%s source=%s files=%d attachments=%d skipped=%d bytes=%d — "
            "archive aborted: %s",
            project_id,
            source,
            counts["files"],
            counts["attachments"],
            counts["skipped"],
            counts["bytes"],
            _why(exc),
        )
        raise
    else:
        logger.info(
            "[WORKSPACE_FILES] project_id=%s source=%s files=%d attachments=%d skipped=%d bytes=%d — archive sent",
            project_id,
            source,
            counts["files"],
            counts["attachments"],
            counts["skipped"],
            counts["bytes"],
        )
    finally:
        if tree is not None:
            await tree.close()


async def _entry(archive: ZipStream, name: str, stream: Any, modified: Optional[datetime]) -> AsyncIterator[bytes]:
    try:
        async with aclosing(archive.file(name, stream.chunks, size=stream.size, modified=modified)) as pieces:
            async for piece in pieces:
                yield piece
    finally:
        await stream.close()


class _Names:
    """The entry names given so far; a taken one gets ``_1``, ``_2``… before its extension."""

    def __init__(self):
        self._taken: Set[str] = set()

    def take(self, name: str) -> str:
        folder, slash, base = name.rpartition("/")
        dot = base.rfind(".")
        stem, extension = (base[:dot], base[dot:]) if dot > 0 else (base, "")
        candidate = name
        number = 1
        while candidate in self._taken:
            candidate = f"{folder}{slash}{stem}_{number}{extension}"
            number += 1
        self._taken.add(candidate)
        return candidate


def _attachment_folder(row: Dict[str, Any]) -> str:
    return AGENT_ATTACHMENTS_FOLDER if attachment_source(row) == ATTACHMENT_SOURCE_AGENT else USER_ATTACHMENTS_FOLDER


def _flat_name(filename: Any) -> str:
    """The stored name kept inside its folder: ``/`` would nest it, and Windows splits on ``\\``."""
    name = str(filename or "").replace("/", "_").replace("\\", "_")
    return "file" if name in ("", ".", "..") else name


def _parsed(value: Any) -> Optional[datetime]:
    try:
        return datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None


def _why(exc: BaseException) -> str:
    if isinstance(exc, (GeneratorExit, asyncio.CancelledError)):
        return "the download was dropped"
    return f"{type(exc).__name__}: {exc}"
