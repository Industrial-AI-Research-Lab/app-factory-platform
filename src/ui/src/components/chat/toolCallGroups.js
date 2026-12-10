export function agentBase(agentId) {
  return typeof agentId === 'string' && agentId ? agentId.split('@')[0] : null
}

function thoughtAgent(message) {
  return agentBase(message.agentId || message.data?.agent_id)
}

function isWorkThought(message) {
  if (message.type !== 'thought') return false
  const phase = message.phase || message.data?.phase || null
  return phase !== 'bidding' && phase !== 'auction'
}

// Bids stay single: each is a different agent's answer to an auction.
export function groupToolCalls(messages, toolJournal) {
  const rows = []
  for (const message of Array.isArray(messages) ? messages : []) {
    if (!message || typeof message !== 'object') continue
    if (message.type === 'tool_result' && toolJournal.pairedResultIds.has(message.id)) continue
    const previous = rows.at(-1)
    if (message.type === 'tool_call' &&
        message.data?.name !== 'ask_human' && message.data?.name !== 'a2a_human_input') {
      if (previous?.kind === 'tool-group' && previous.calls[0].run_id === message.run_id) {
        previous.calls.push(message)
      } else {
        rows.push({ kind: 'tool-group', id: message.id ?? message.sequence, calls: [message] })
      }
    } else if (isWorkThought(message) && thoughtAgent(message)) {
      const agent = thoughtAgent(message)
      if (previous?.kind === 'thought-group' && previous.agent === agent &&
          previous.thoughts[0].run_id === message.run_id &&
          (previous.thoughts[0].workflowNodeId ?? null) === (message.workflowNodeId ?? null)) {
        previous.thoughts.push(message)
      } else {
        rows.push({ kind: 'thought-group', id: message.id ?? message.sequence, agent, thoughts: [message] })
      }
    } else {
      rows.push({ kind: 'message', message })
    }
  }
  return rows
}
