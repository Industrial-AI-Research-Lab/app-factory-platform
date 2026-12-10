from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends

from api import deps
from api.auth.middleware import require_auth
from api.auth.tenant_context import TenantContext, get_tenant_context
from generation.schemas import GeneratorInfo
from generation.service import GenerationService

router = APIRouter(
    prefix="/api/generation",
    tags=["generation"],
    dependencies=[Depends(require_auth)],
)


@router.get("/generators", response_model=List[GeneratorInfo])
async def list_generators(
    ctx: TenantContext = Depends(get_tenant_context),
) -> List[GeneratorInfo]:
    _ = ctx
    service = GenerationService(deps.get_storage())
    return service.list_generators()
