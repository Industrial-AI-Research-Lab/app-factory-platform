"""A workflow is in use while an unfinished project runs it: the project's ``workflow_id``
is the workflow's ``_id``, or a name that resolves to this workflow for the project's tenant.
"""
from __future__ import annotations

from typing import Any, Dict, List, Set

from fastapi import HTTPException

from orchestration.project_workflow import resolve_project_workflow
from schemas.project_listing import PROJECT_LIST_MAX_LIMIT

LISTED_PROJECTS = 10


async def workflow_project_refs(
    storage, workflow: Dict[str, Any], *, id_references: bool = True,
) -> List[Dict[str, Any]]:
    """The ``workflow_refs`` filter of project listing that matches the projects running
    this workflow."""
    workflow_id = workflow.get("_id")
    refs: List[Dict[str, Any]] = []
    if id_references and workflow_id:
        refs.append({"workflow_id": workflow_id, "tenant_ids": None})
    name = str(workflow.get("name") or "").strip()
    if not name or name == workflow_id:
        return refs
    tenants = [
        tenant_id
        for tenant_id in await storage.distinct_project_tenants(name)
        if await _name_resolves_to(storage, name, tenant_id, workflow_id)
    ]
    if tenants:
        refs.append({"workflow_id": name, "tenant_ids": tenants})
    return refs


async def project_refs_for_workflow_id(storage, workflow_id: str) -> List[Dict[str, Any]]:
    """A deleted workflow still matches the projects that stored its id."""
    workflow = await storage.get_workflow_definition(workflow_id)
    if not workflow:
        return [{"workflow_id": workflow_id, "tenant_ids": None}]
    return await workflow_project_refs(storage, workflow)


async def _name_resolves_to(storage, name: str, tenant_id: Any, workflow_id: Any) -> bool:
    resolved = await resolve_project_workflow(storage, name, str(tenant_id or "").strip())
    return bool(resolved) and resolved.get("_id") == workflow_id


async def projects_running_workflow(
    storage, workflow: Dict[str, Any], *, id_references: bool = True,
) -> List[Dict[str, Any]]:
    refs = await workflow_project_refs(storage, workflow, id_references=id_references)
    if not refs:
        return []
    running: List[Dict[str, Any]] = []
    offset = 0
    while offset is not None:
        page = await storage.list_projects(
            limit=PROJECT_LIST_MAX_LIMIT, offset=offset, workflow_refs=refs, finished=False,
        )
        running.extend(page["projects"])
        offset = page["next_offset"]
    return running


def _label(workflow: Dict[str, Any]) -> Any:
    return workflow.get("display_name") or workflow.get("name") or workflow.get("_id")


def _workflow_in_use(message: str, conflicts: List[Dict[str, Any]]) -> HTTPException:
    return HTTPException(
        status_code=409,
        detail={
            "code": "workflow_in_use",
            "message": message,
            "conflicts": conflicts[:LISTED_PROJECTS],
        },
    )


async def refuse_while_projects_run(
    storage, workflow: Dict[str, Any], *, action: str, id_references: bool = True,
) -> None:
    running = await projects_running_workflow(storage, workflow, id_references=id_references)
    if not running:
        return
    raise _workflow_in_use(
        f"Cannot {action} workflow '{_label(workflow)}' while {len(running)} unfinished "
        "project(s) run it",
        [{"id": p.get("project_id"), "reason": p.get("status")} for p in running],
    )


async def refuse_while_projects_wait_at(
    storage, message_store, workflow: Dict[str, Any], step_ids: Set[Any],
) -> None:
    """A project parked at an approval on a step the save removes would fail when resumed.

    Only approvals are checked: a project waits at one until someone answers, but is left
    inside a step only when a restart cuts its run off. Either way, resuming at a step that
    is gone fails the project with the reason.
    """
    if not step_ids or message_store is None:
        return
    waiting: List[Dict[str, Any]] = []
    blocked: Set[str] = set()
    for project in await projects_running_workflow(storage, workflow):
        approvals = await message_store.get_pending_approvals_for_project(project.get("project_id"))
        gates = [(a.get("data") or {}).get("gate_node_id") for a in approvals]
        gate = next((g for g in gates if g and g in step_ids), None)
        if gate:
            blocked.add(gate)
            waiting.append({"id": project.get("project_id"), "reason": f"waiting at {gate}"})
    if waiting:
        steps = ", ".join(f"'{s}'" for s in sorted(blocked))
        raise _workflow_in_use(
            f"Cannot remove step(s) {steps} from workflow '{_label(workflow)}' while "
            f"{len(waiting)} unfinished project(s) wait at them",
            waiting,
        )
