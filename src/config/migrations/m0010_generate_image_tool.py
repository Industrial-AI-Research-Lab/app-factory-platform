from datetime import datetime, timezone

from uuid_utils import uuid7


VERSION = 10
NAME = "generate_image_tool"

TOOL_NAME = "generate_image"
DESCRIPTION = (
    "Generate one image with the platform's image model; the image is saved to "
    "the project's agent files and its cost is charged to the run."
)


async def up(ctx):
    now = datetime.now(timezone.utc)
    # Freeze the original schema here. Later catalog changes must not alter this migration.
    result = await ctx.db["tool_configurations"].update_one(
        {"tenant_id": "__system__", "name": TOOL_NAME},
        {
            "$setOnInsert": {
                "_id": str(uuid7()),
                "display_name": "Generate Image",
                "description": DESCRIPTION,
                "short_description": DESCRIPTION,
                "long_description": DESCRIPTION,
                "metadata": {"seed_description_baseline": DESCRIPTION},
                "source": "builtin",
                "category": "attachments",
                "enabled": True,
                "schema": {
                    "type": "object",
                    "properties": {
                        "prompt": {
                            "type": "string",
                            "maxLength": 4000,
                            "description": "What to draw.",
                        },
                    },
                    "required": ["prompt"],
                },
                "created_at": now,
                "created_by": "system",
                "updated_at": now,
                "updated_by": "system",
            },
        },
        upsert=True,
    )
    return {"inserted_tools": int(result.upserted_id is not None)}
