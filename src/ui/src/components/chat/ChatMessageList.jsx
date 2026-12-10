import { useMemo } from 'react'
import MessageRenderer from './MessageRenderer'
import ToolCallGroup from './ToolCallGroup'
import ThoughtGroup from './ThoughtGroup'
import { groupToolCalls } from './toolCallGroups'
import { AttachmentNames, useProjectAttachmentNames } from './research/useAttachmentNames'

// A pass is shown only when the thoughts name their node, or when the agent ran
// exactly one map node; two passes of one agent would be a guess.
export function progressForThoughts(mapProgress, row) {
  const passes = Array.isArray(mapProgress) ? mapProgress : []
  const nodeIds = new Set(row.thoughts.map(thought => thought.workflowNodeId).filter(Boolean))
  if (nodeIds.size === 1) return passes.find(pass => nodeIds.has(pass.nodeId)) || null
  if (nodeIds.size > 1) return null
  const byAgent = passes.filter(pass => pass.agentType === row.agent)
  return byAgent.length === 1 ? byAgent[0] : null
}

export default function ChatMessageList({ messages, toolJournal, mapProgress, ...messageProps }) {
  const rows = useMemo(() => groupToolCalls(messages, toolJournal), [messages, toolJournal])
  const attachmentNames = useProjectAttachmentNames(messageProps.projectId, messages)
  return <AttachmentNames.Provider value={attachmentNames}>{rows.map(row => {
    if (row.kind === 'tool-group') {
      return (
        <ToolCallGroup
          key={JSON.stringify(['tools', row.calls[0].run_id, row.id])}
          calls={row.calls}
          toolJournal={toolJournal}
          projectId={messageProps.projectId}
        />
      )
    }
    if (row.kind === 'thought-group') {
      if (row.thoughts.length === 1) {
        const message = row.thoughts[0]
        return (
          <MessageRenderer
            key={JSON.stringify(['message', message.id ?? message.sequence])}
            message={message}
            toolJournal={toolJournal}
            {...messageProps}
          />
        )
      }
      return (
        <ThoughtGroup
          key={JSON.stringify(['thoughts', row.thoughts[0].run_id, row.id])}
          thoughts={row.thoughts}
          progress={progressForThoughts(mapProgress, row)}
        />
      )
    }
    return (
      <MessageRenderer
        key={JSON.stringify(['message', row.message.id ?? row.message.sequence])}
        message={row.message}
        toolJournal={toolJournal}
        {...messageProps}
      />
    )
  })}</AttachmentNames.Provider>
}
