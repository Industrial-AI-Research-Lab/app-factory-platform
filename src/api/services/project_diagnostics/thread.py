import json
from uuid import NAMESPACE_URL, uuid4, uuid5

from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError

from storage.message_store import DIAGNOSTIC_ANSWER, DIAGNOSTIC_QUESTION


def question_id(project_id, run_id, user_id, request_id):
    key = json.dumps(
        [DIAGNOSTIC_QUESTION, project_id, run_id, user_id, str(request_id or uuid4())]
    )
    return str(uuid5(NAMESPACE_URL, key))


async def record_once(store, emitter, project_id, run_id, doc_id, kind, content, data):
    scope = {"project_id": project_id, "run_id": run_id, "type": kind, "id": doc_id}
    row = await store.messages.find_one(scope, {"_id": 0})
    if row is None:
        try:
            row = await store.append(
                project_id,
                {"type": kind, "content": content, "data": data},
                run_id=run_id,
                message_id=doc_id,
            )
        except DuplicateKeyError:
            row = await store.messages.find_one(scope, {"_id": 0})
            if row is None:
                raise
        else:
            if emitter:
                await emitter.emit(
                    "project_assistant_message",
                    run_id,
                    {
                        "project_id": project_id,
                        "run_id": run_id,
                        "sequence": row["sequence"],
                    },
                )
    if kind == DIAGNOSTIC_QUESTION and row.get("content") != content:
        raise HTTPException(
            409, "Этот идентификатор уже использован для другого вопроса."
        )
    return row


async def thread_history(store, project_id, run_id, viewer_id, before, limit):
    scope = {"project_id": project_id, "run_id": run_id}
    where = {**scope, "type": DIAGNOSTIC_QUESTION}
    if before is not None:
        where["sequence"] = {"$lt": before}
    questions = (
        await store.messages.find(
            where,
            {
                "_id": 0,
                "id": 1,
                "sequence": 1,
                "content": 1,
                "created_at": 1,
                "data.author_id": 1,
            },
        )
        .sort("sequence", -1)
        .limit(limit + 1)
        .to_list(length=limit + 1)
    )
    has_earlier = len(questions) > limit
    questions = questions[:limit]
    if not questions:
        return {"run_id": run_id, "turns": [], "has_earlier": False}
    replies = store.messages.find(
        {
            **scope,
            "type": DIAGNOSTIC_ANSWER,
            "data.reply_to": {"$in": [q["id"] for q in questions]},
        },
        {"_id": 0, "content": 1, "data.reply_to": 1, "sequence": 1},
    ).sort("sequence", 1)
    answers = {
        row["data"]["reply_to"]: row for row in await replies.to_list(length=None)
    }
    turns = []
    for q in reversed(questions):
        answer = answers.get(q["id"])
        turns.append(
            {
                "id": q["id"],
                "sequence": q["sequence"],
                "question": q["content"],
                "mine": (q.get("data") or {}).get("author_id") == viewer_id,
                "created_at": q["created_at"],
                "answer": answer["content"]
                if answer and answer["sequence"] > q["sequence"]
                else None,
            }
        )
    return {"run_id": run_id, "turns": turns, "has_earlier": has_earlier}
