import logging
from typing import Any, Optional, Protocol, TypedDict, NotRequired, Sequence

logger = logging.getLogger(__name__)


class FollowupScopeData(TypedDict):
    prompt: str
    agent: Any
    constraints: dict[str, dict[str, Any]]
    bound: NotRequired[dict[str, Sequence[str]]]


class FollowupAnswerMessage(TypedDict):
    content: str
    metadata: dict[str, Any]


class FollowupScope(Protocol):
    async def scope(
        self, shared_context: Any, agents: list, project_id: str
    ) -> Optional[FollowupScopeData]:
        ...

    def answer_message(
        self, question: str, answer: str, scope: FollowupScopeData, tool_results: list
    ) -> Optional[FollowupAnswerMessage]:
        ...


_provider: Optional[FollowupScope] = None


def install_followup_scope(provider: Optional[FollowupScope]) -> None:
    global _provider
    _provider = provider


async def followup_scope(
    shared_context: Any, agents: list, project_id: str
) -> Optional[FollowupScopeData]:
    if _provider is None:
        logger.info(
            "[POSTRUN_CHAT] project_id=%s — no follow-up scope provider installed; plain chat path",
            project_id,
        )
        return None
    return await _provider.scope(shared_context, agents, project_id)


def followup_answer_message(
    question: str, answer: str, scope: Optional[FollowupScopeData], tool_results: list
) -> Optional[FollowupAnswerMessage]:
    if _provider is None or scope is None:
        return None
    return _provider.answer_message(question, answer, scope, tool_results)
