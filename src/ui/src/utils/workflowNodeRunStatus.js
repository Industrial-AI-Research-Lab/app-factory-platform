const TERMINAL = new Set(['completed', 'failed', 'cancelled'])

function phaseEventKind(type) {
  const t = (type || '').toString()
  if (!t.startsWith('phase.')) return null
  if (t.endsWith('.started')) return 'started'
  if (t.endsWith('.completed')) return 'completed'
  if (t.endsWith('.failed')) return 'failed'
  return null
}

function eventsAfterLastRevert(events) {
  const list = events || []
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i]?.type === 'project_reverted') return list.slice(i + 1)
  }
  return list
}

function nodesWithLabel(nodes, label) {
  return (nodes || []).filter((n) => n.phase_label === label).map((n) => n.id)
}

function markNodes(target, ids) {
  for (const id of ids) {
    if (id) target.add(id)
  }
}

function edgeEnds(edge) {
  return {
    from: edge?.from ?? edge?.source ?? null,
    to: edge?.to ?? edge?.target ?? null,
  }
}

function phaseLabeledAncestors(nodes, edges, seedId) {
  if (!seedId) return []
  const labels = new Map()
  for (const n of nodes || []) {
    if (n?.id) labels.set(n.id, n.phase_label)
  }
  const preds = new Map()
  for (const e of edges || []) {
    // Same cut as WorkflowEngine cycle checks: rejected edges are retry
    // loops, not forward ancestry.
    if ((e?.condition || '').toString() === 'rejected') continue
    const { from, to } = edgeEnds(e)
    if (!from || !to) continue
    if (!preds.has(to)) preds.set(to, [])
    preds.get(to).push(from)
  }
  const seen = new Set()
  const stack = [...(preds.get(seedId) || [])]
  const out = []
  while (stack.length) {
    const id = stack.pop()
    if (!id || seen.has(id)) continue
    seen.add(id)
    const label = labels.get(id)
    if (typeof label === 'string' && label.length > 0) out.push(id)
    for (const p of preds.get(id) || []) stack.push(p)
  }
  return out
}

function isRestoredCut(relevant, runRestored) {
  if (runRestored) return true
  return relevant.some((e) => e?.type === 'checkpoint_restored')
}

export function deriveWorkflowNodeRunStatus({
  nodes = [],
  edges = [],
  currentPhase = null,
  projectStatus = null,
  events = [],
  runRestored = false,
} = {}) {
  const statusById = {}
  const projectDone = TERMINAL.has((projectStatus || '').toLowerCase())
  const labels = new Set(
    (nodes || []).map((n) => n.phase_label).filter((l) => typeof l === 'string' && l.length > 0)
  )
  const relevant = eventsAfterLastRevert(events)
  const restoredCut = isRestoredCut(relevant, runRestored)

  const instances = []
  for (const e of relevant) {
    const kind = phaseEventKind(e?.type)
    if (!kind) continue
    const phase = (e?.data?.phase ?? '').toString()
    if (!phase) continue
    const nodeId = e?.data?.node_id ?? null
    if (kind === 'started') {
      instances.push({ phase, nodeId, open: true })
      continue
    }
    for (let i = instances.length - 1; i >= 0; i--) {
      if (instances[i].phase === phase && instances[i].open) {
        instances[i].open = false
        if (!instances[i].nodeId && nodeId) instances[i].nodeId = nodeId
        break
      }
    }
  }

  const hasPhaseHistory = instances.length > 0
  const passed = new Set()
  for (const inst of instances) {
    if (inst.open) continue
    if (inst.nodeId && (nodes || []).some((n) => n.id === inst.nodeId)) {
      passed.add(inst.nodeId)
    } else {
      markNodes(passed, nodesWithLabel(nodes, inst.phase))
    }
  }

  const current = new Set()
  let currentPhaseRaw = null
  const phaseIsNode = currentPhase != null && labels.has(currentPhase)

  if (!projectDone && phaseIsNode) {
    let openInst = null
    for (let i = instances.length - 1; i >= 0; i--) {
      if (instances[i].phase === currentPhase) {
        openInst = instances[i]
        break
      }
    }
    if (openInst && openInst.open) {
      if (openInst.nodeId && (nodes || []).some((n) => n.id === openInst.nodeId)) {
        current.add(openInst.nodeId)
      } else {
        markNodes(current, nodesWithLabel(nodes, currentPhase))
      }
    } else if (!hasPhaseHistory || openInst == null) {
      markNodes(current, nodesWithLabel(nodes, currentPhase))
    }
  } else if (!projectDone && currentPhase && !phaseIsNode) {
    currentPhaseRaw = currentPhase
  }

  let synthesizedPrior = false
  if (restoredCut && !projectDone) {
    const seed =
      [...current][0] ||
      [...instances].reverse().find((i) => i.open && i.nodeId)?.nodeId ||
      null
    const ancestors = phaseLabeledAncestors(nodes, edges, seed)
    if (ancestors.length > 0) {
      markNodes(passed, ancestors)
      synthesizedPrior = true
    }
  }

  for (const n of nodes || []) {
    if (current.has(n.id)) statusById[n.id] = 'current'
    else if (passed.has(n.id)) statusById[n.id] = 'passed'
  }

  const hasClosed = instances.some((i) => !i.open)
  const phaseHistoryUnavailable = restoredCut
    ? !synthesizedPrior && !hasClosed
    : !hasPhaseHistory

  return {
    statusById,
    phaseHistoryUnavailable,
    currentPhaseRaw,
  }
}

export function canOpenWorkflowInEditor(viewer, workflowTenantId) {
  if (!viewer) return false
  if (viewer.role === 'root') return true
  return Boolean(workflowTenantId) && workflowTenantId === viewer.tenant_id
}
