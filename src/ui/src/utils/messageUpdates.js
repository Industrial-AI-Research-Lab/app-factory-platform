export function mergeMessageUpdates(prior, incoming) {
  const byId = new Map(prior.map(message => [message.id, message]))
  for (const message of incoming) byId.set(message.id, message)
  return [...byId.values()].sort((a, b) => a.sequence - b.sequence)
}

export function approvalWatchIds(messages) {
  return [...new Set(messages.filter(message => message.type === 'approval' && message.status === 'pending')
    .map(message => message.data?.approval_id).filter(id => typeof id === 'string' && id.trim()))]
}
