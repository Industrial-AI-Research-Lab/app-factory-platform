from config import bifrost_route_backfill as backfill
from llm import legacy_model_routes, selected_model_routes

VERSION = 9
NAME = "pin_legacy_system_bifrost_routes"
CHECKSUM_INCLUDES = (backfill, legacy_model_routes, selected_model_routes)
FATAL = True


async def up(ctx):
    result = await backfill.apply(ctx.db)
    return result
