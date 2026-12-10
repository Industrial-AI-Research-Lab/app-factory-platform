import logging

VERSION = 6
NAME = "assistant_history_and_sequence_high_water_marks"

logger = logging.getLogger(__name__)


async def _convert_history(messages):
    # Ordinary chat replies use in_reply_to. Only the pilot wrote reply_to with this sender.
    replies = messages.find(
        {
            "type": {"$in": ["assistant", "diagnostic_answer"]},
            "data.agent_id": "metaagent",
            "data.reply_to": {"$type": "string", "$ne": ""},
            "run_id": {"$type": "string", "$ne": ""},
            "project_id": {"$type": "string", "$ne": ""},
            "sequence": {"$type": ["int", "long"], "$gt": 0},
        },
        {"id": 1, "sequence": 1, "project_id": 1, "run_id": 1, "data.reply_to": 1},
    )
    changes = 0
    async for reply in replies:
        scope = {"project_id": reply["project_id"], "run_id": reply["run_id"]}
        parent = await messages.update_one(
            {
                **scope,
                "id": reply["data"]["reply_to"],
                "type": {"$in": ["user", "diagnostic_question"]},
                "sequence": {"$lt": reply["sequence"]},
            },
            {"$set": {"type": "diagnostic_question"}},
        )
        if not parent.matched_count:
            logger.warning(
                "[MIGRATE] project=%s run=%s reply=%s — no matching assistant question",
                reply["project_id"],
                reply["run_id"],
                reply.get("id"),
            )
            continue
        updated = await messages.update_one(
            {"_id": reply["_id"], **scope, "type": "assistant"},
            {"$set": {"type": "diagnostic_answer"}},
        )
        changes += parent.modified_count + updated.modified_count
    return changes


def _max_slot_by_project(field):
    return [
        {
            "$match": {
                "project_id": {"$type": "string", "$ne": ""},
                field: {"$type": ["int", "long"], "$gt": 0},
            }
        },
        {"$group": {"_id": "$project_id", "slot": {"$max": "$" + field}}},
    ]


async def up(ctx):
    messages = ctx.db["messages"]
    converted = await _convert_history(messages)
    # Before monotonic allocation a run-scoped rewind could leave a sibling's messages or file stamps above the counter.
    high_water_marks = messages.aggregate(
        [
            *_max_slot_by_project("sequence"),
            {
                "$unionWith": {
                    "coll": "file_artifacts",
                    "pipeline": _max_slot_by_project("checkpoint_sequence"),
                }
            },
            {"$group": {"_id": "$_id", "slot": {"$max": "$slot"}}},
        ],
        allowDiskUse=True,
    )
    repaired = 0
    async for row in high_water_marks:
        result = await ctx.db["message_sequences"].update_one(
            {"project_id": row["_id"]}, {"$max": {"sequence": row["slot"]}}, upsert=True
        )
        repaired += int(result.modified_count > 0 or result.upserted_id is not None)
    return {"converted_messages": converted, "repaired_counters": repaired}
