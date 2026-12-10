from copy import deepcopy


def approval_state(message):
    return deepcopy((message.get("status"), message.get("data")))


def watch_pending_approval(watched, message):
    data = message.get("data")
    if message.get("type") != "approval" or not isinstance(data, dict):
        return
    approval_id = data.get("approval_id")
    if not isinstance(approval_id, str) or not approval_id:
        return
    if message.get("status") == "pending":
        watched[approval_id] = approval_state(message)
    else:
        watched.pop(approval_id, None)


async def changed_watched_approvals(store, project_id, watched, *, run_id=None):
    if not watched:
        return []
    kwargs = {"run_id": run_id} if run_id is not None else {}
    ids = list(watched)
    if all(type(data.get("revision")) is int and data["revision"] >= 0 for _, data in watched.values()):
        states = await store.get_approval_states(project_id, ids, **kwargs)
        current = {row["data"]["approval_id"]: row for row in states}
        ids = [
            key for key, (status, data) in watched.items()
            if key in current and (status, data["revision"]) != (
                current[key]["status"], current[key]["data"].get("revision")
            )
        ]
        for key in watched.keys() - current.keys():
            watched.pop(key)
        if not ids:
            return []
    records = await store.get_approvals_by_ids(project_id, ids, **kwargs)
    current = {
        row["data"]["approval_id"]: row
        for row in records
        if isinstance(row.get("data"), dict)
    }
    changed = [
        current[key]
        for key, sent in watched.items()
        if key in current and approval_state(current[key]) != sent
    ]
    for key in ids:
        if key not in current:
            watched.pop(key)
    return changed


async def pending_before_cursor(store, project_id, after, *, run_id=None):
    if after <= 0:
        return []
    fetch = getattr(store, "get_pending_approvals_for_watch", None)
    if not callable(fetch):
        return []
    kwargs = {"run_id": run_id} if run_id is not None else {}
    rows = await fetch(project_id, after, **kwargs)
    return rows if isinstance(rows, list) else []
