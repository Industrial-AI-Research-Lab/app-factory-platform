import asyncio
import logging
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from pydantic import AwareDatetime, BaseModel, Field

from api.auth.middleware import require_auth, require_role
from api.deps import get_orchestrator, get_storage
from orchestration.file_records_move_job import MovePlan, run_file_records_move
from orchestration.file_records_move_queue import FileRecordsQueue

logger = logging.getLogger(__name__)

router = APIRouter(tags=["admin"], dependencies=[Depends(require_role("root"))])

_REPORTS_SHOWN = 50
_STOP_WAIT_SECONDS = 5.0


class StartMoveRequest(BaseModel):
    deadline: AwareDatetime
    stage_size: int = Field(20, ge=1, le=100)
    stages: Optional[int] = Field(None, ge=1)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _refuse(status_code: int, error: str, message: str) -> HTTPException:
    return HTTPException(status_code=status_code, detail={"error": error, "message": message})


def _queue(orchestrator, storage) -> FileRecordsQueue:
    manager = getattr(orchestrator, "container_manager", None)
    if manager is None or not manager.enabled or manager.artifact_store is None or storage is None:
        raise _refuse(
            409, "sandbox_disabled", "this stand has no sandbox or no store of file records"
        )
    return FileRecordsQueue(storage.db, manager.artifact_store, manager.settings.scope)


def _running(app: FastAPI) -> bool:
    task = getattr(app.state, "file_records_move", None)
    return task is not None and not task.done()


def _refuse_while_running(app: FastAPI) -> None:
    if _running(app):
        raise _refuse(409, "move_running", "a move of file records is already running here")


@router.post("/api/admin/file-records-move", status_code=202)
async def start_file_records_move(
    body: StartMoveRequest, request: Request, user: dict = Depends(require_auth)
):
    orchestrator = get_orchestrator()
    queue = _queue(orchestrator, get_storage())
    _refuse_while_running(request.app)
    if body.deadline <= _now():
        raise _refuse(422, "deadline_passed", "the deadline must be later than now")
    scan = await queue.scan()
    # The scan awaited the database, so another start may have begun meanwhile.
    _refuse_while_running(request.app)
    plan = MovePlan(body.deadline, body.stage_size, body.stages)
    walk = [project_id for project_id, _ in scan.projects]
    queued = scan.counts()
    request.app.state.file_records_move = asyncio.create_task(
        run_file_records_move(orchestrator, queue, walk, plan, now=_now),
        name="file-records-move",
    )
    logger.info(
        "[FILE_MOVE] scope=%s user_id=%s deadline=%s stage_size=%d stages=%s "
        "queued_projects=%d queued_files=%d — run started",
        queue.scope,
        user["_id"],
        body.deadline.isoformat(),
        body.stage_size,
        body.stages,
        queued["projects"],
        queued["files"],
    )
    return {
        "scope": queue.scope,
        "deadline": body.deadline.isoformat(),
        "stage_size": body.stage_size,
        "stages": body.stages,
        "queued": queued,
        "without_project": scan.without_project,
    }


@router.get("/api/admin/file-records-move")
async def file_records_move_status(request: Request):
    queue = _queue(get_orchestrator(), get_storage())
    scan = await queue.scan()
    return {
        "scope": queue.scope,
        "running": _running(request.app),
        "total": await queue.totals(),
        "remaining": scan.counts(),
        "reports": await queue.reports(_REPORTS_SHOWN),
    }


async def stop_file_records_move(app: FastAPI) -> None:
    """Cancels a running move so that a stopping backend opens no further project."""
    task = getattr(app.state, "file_records_move", None)
    if task is None or task.done():
        return
    task.cancel()
    try:
        await asyncio.wait_for(asyncio.shield(task), timeout=_STOP_WAIT_SECONDS)
    except asyncio.TimeoutError:
        logger.warning(
            "[FILE_MOVE] waited_seconds=%g — the backend stops while the move still saves a "
            "project's sandbox; if the save does not finish, the sandbox stays running and "
            "the next open of the project reattaches to it",
            _STOP_WAIT_SECONDS,
        )
    except asyncio.CancelledError:
        pass
