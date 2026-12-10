"""Health check routes"""

from fastapi import APIRouter, Depends
import logging

from api.deps import get_storage, get_container_manager, get_orchestrator
from pymongo.errors import ServerSelectionTimeoutError, OperationFailure
from sandbox.health_guard import HealthGuard

router = APIRouter(tags=["health"])
_guard = HealthGuard()


def get_health_guard() -> HealthGuard:
    return _guard


# Health details logging flag
HEALTH_DETAILS_LOG_ENABLED = False


def set_health_logging(enabled: bool):
    global HEALTH_DETAILS_LOG_ENABLED
    HEALTH_DETAILS_LOG_ENABLED = enabled


@router.get("/")
async def root():
    """Health check"""
    orchestrator = get_orchestrator()
    return {
        "status": "running",
        "version": "0.1.0",
        "agents": len(orchestrator.agent_pool) if orchestrator else 0,
    }


@router.get("/api/health")
async def api_health():
    """Lightweight API health endpoint for UI probes."""
    return {"status": "ok"}


@router.get("/api/health/details")
async def api_health_details(guard: HealthGuard = Depends(get_health_guard)):
    """Detailed health for API, MongoDB, and the sandbox provider."""
    storage = get_storage()
    container_manager = get_container_manager()

    api = {"status": "up"}

    mongodb_status = {"status": "down", "error": None}
    try:
        if storage and getattr(storage, "client", None):
            await storage.client.admin.command("ping")
            mongodb_status = {"status": "up", "error": None}
        else:
            mongodb_status = {"status": "down", "error": "Storage not initialized"}
    except (OperationFailure, ServerSelectionTimeoutError) as e:
        mongodb_status = {"status": "down", "error": str(e)}
    except Exception as e:
        mongodb_status = {"status": "down", "error": str(e)}

    container = {
        "enabled": False,
        "provider": None,
        "status": "down",
        "cli_path": None,
        "version": None,
        "exit_code": None,
        "error": "Container manager not initialized",
    }
    if container_manager:
        container = await guard.check(container_manager)

    return {
        "api": api,
        "mongodb": mongodb_status,
        "sandbox": container,
        # Older independently deployed UIs still read this key.
        "container_use": container,
    }


@router.post("/api/health/logging/enable")
async def enable_health_logging():
    """Enable console access logging for /api/health/details."""
    set_health_logging(True)
    logging.info("[HEALTH] details logging ENABLED")
    return {"status": "enabled"}


@router.post("/api/health/logging/disable")
async def disable_health_logging():
    """Disable console access logging for /api/health/details."""
    set_health_logging(False)
    logging.info("[HEALTH] details logging DISABLED")
    return {"status": "disabled"}
