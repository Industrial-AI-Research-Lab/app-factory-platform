from datetime import datetime, timezone

from uuid_utils import uuid7


VERSION = 7
NAME = "sandbox_attachment_upload_tool"

TOOL_NAME = "attachment_upload_from_sandbox"
DESCRIPTION = "Save a file from the project sandbox workspace as a project attachment."


async def up(ctx):
    now = datetime.now(timezone.utc)
    # Freeze the original schema here. Later catalog changes must not alter this migration.
    result = await ctx.db["tool_configurations"].update_one(
        {"tenant_id": "__system__", "name": TOOL_NAME},
        {
            "$setOnInsert": {
                "_id": str(uuid7()),
                "display_name": "Save Sandbox File as Attachment",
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
                        "path": {"type": "string", "description": "File path relative to the workspace."},
                        "filename": {"type": "string", "description": "Optional attachment filename."},
                        "content_type": {"type": "string", "description": "Optional MIME type."},
                    },
                    "required": ["path"],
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
