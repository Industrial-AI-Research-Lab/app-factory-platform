from typing import Any

# Written as the author when no user made the project's first save; it is not a person.
_NO_USER = "system"


def _creator_id(created_by: Any) -> str | None:
    if not created_by or created_by == _NO_USER:
        return None
    return str(created_by)


async def _creators(
    storage, created_by_values: list[Any]
) -> list[dict[str, Any] | None]:
    creator_ids = [_creator_id(created_by) for created_by in created_by_values]
    known_ids = {creator_id for creator_id in creator_ids if creator_id}
    names = await storage.get_user_names(sorted(known_ids)) if known_ids else {}
    return [
        {"user_id": creator_id, "name": names.get(creator_id)} if creator_id else None
        for creator_id in creator_ids
    ]


async def attach_creators(storage, projects: list[dict[str, Any]]) -> None:
    """Replace each raw created_by with creator; all names come from one lookup."""
    creators = await _creators(
        storage, [project.pop("created_by", None) for project in projects]
    )
    for project, creator in zip(projects, creators):
        project["creator"] = creator


async def project_creator(storage, project: dict[str, Any]) -> dict[str, Any] | None:
    [creator] = await _creators(storage, [project.get("created_by")])
    return creator
