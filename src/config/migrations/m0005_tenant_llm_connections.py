from config import tenant_llm_connection_backfill as backfill

VERSION = 5
NAME = "tenant_llm_connections_backfill"
CHECKSUM_INCLUDES = (backfill,)
FATAL = False


async def up(ctx):
    return await backfill.apply(ctx.db)
