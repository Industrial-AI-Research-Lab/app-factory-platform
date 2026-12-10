// A run that ends closes every open pass, even one whose map.completed was lost.
const RUN_END_EVENTS = new Set([
  'project_completed', 'project_failed', 'project_cancelled', 'project_stopped', 'project_reverted',
])

// Per map node: `done` counts items whose latest attempt completed, plus the
// items a re-entered node kept from an earlier pass (`reused` on map.started).
export function mapProgressFromEvents(events) {
  const passes = {}
  for (const event of Array.isArray(events) ? events : []) {
    if (RUN_END_EVENTS.has(event?.type)) {
      for (const pass of Object.values(passes)) {
        if (pass.running) Object.assign(pass, { running: false, status: event.type })
      }
      continue
    }
    const data = event?.data || {}
    const nodeId = data.node_id
    if (!nodeId) continue
    if (event.type === 'map.started') {
      passes[nodeId] = {
        label: data.label || nodeId,
        agentType: data.agent_type || null,
        total: data.total ?? 0,
        reused: data.reused ?? 0,
        statuses: {},
        running: true,
        status: 'running',
      }
      continue
    }
    const pass = passes[nodeId]
    if (!pass) continue
    if (event.type === 'map.item_finished') pass.statuses[data.index] = data.status
    if (event.type === 'map.completed') {
      pass.running = false
      pass.status = data.status || 'completed'
    }
  }
  return Object.fromEntries(
    Object.entries(passes).map(([nodeId, pass]) => [
      nodeId,
      {
        label: pass.label,
        agentType: pass.agentType,
        total: pass.total,
        done: pass.reused + Object.values(pass.statuses).filter(s => s === 'completed').length,
        running: pass.running,
        status: pass.status,
      },
    ]),
  )
}

export function runningMapProgress(events) {
  return allMapProgress(events).filter(progress => progress.running)
}

export function allMapProgress(events) {
  return Object.entries(mapProgressFromEvents(events))
    .map(([nodeId, progress]) => ({ nodeId, ...progress }))
}
