export function parseWorkflowBuilderMode(raw) {
  return raw === 'json' ? 'json' : 'visual'
}

export function workflowBuilderSearchParams({ workflowId, mode } = {}) {
  const next = new URLSearchParams()
  if (workflowId) next.set('workflow', String(workflowId))
  next.set('mode', mode === 'json' ? 'json' : 'visual')
  return next
}

export function workflowNotFoundMessage(id) {
  return `Workflow ${id} not found or not available`
}
