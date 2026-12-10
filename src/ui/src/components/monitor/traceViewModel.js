import { paletteCss } from '../../theme/palette.js'
import { maskBrand } from '../../utils/brand.js'

const EDGE_SEMANTICS = {
  contains: { label: 'contains', palette: 'slate' },
  starts: { label: 'starts', palette: 'blue' },
  uses: { label: 'uses', palette: 'amber' },
  delegates: { label: 'delegates', palette: 'violet' },
  returns: { label: 'returns', palette: 'violet' },
  called: { label: 'calls', palette: 'sky' },
  returned: { label: 'returns', palette: 'sky' },
  selected: { label: 'selected', palette: 'violet' },
  forked_from: { label: 'forked from', palette: 'violet' },
  reverted_to: { label: 'reverted to', palette: 'rose' },
  awaits_approval: { label: 'awaits approval', palette: 'orange' },
  produced: { label: 'produces', palette: 'emerald' },
  failed: { label: 'failed', palette: 'rose' },
}

const SHORT_TRACE_NODE_TYPES = new Set(['input', 'agent_attempt', 'delegation', 'tool', 'approval', 'result', 'output', 'error'])
const TRACE_TYPE_FILTERS = {
  agents: new Set(['agent_attempt', 'delegation']),
  llm: new Set(['llm_call']),
  tools: new Set(['tool', 'tool_call', 'tool_result']),
  checkpoints: new Set(['snapshot', 'rollback']),
}

const TRACE_REFRESH_MIN_INTERVAL_MS = 2000
const TRACE_REFRESH_EVENT_TYPES = new Set([
  'project_started', 'project_completed', 'project_failed', 'project_reverted',
  'task_attempt', 'task_completed', 'task_failed', 'task_error',
  'tool_call', 'tool_result', 'tool_executed', 'tool_started', 'tool_completed', 'tool_failed',
  'approval_requested', 'approval_approved', 'approval_rejected', 'approval_resolved',
  'snapshot_created', 'rollback', 'workflow_rollback', 'message_appended',
  'agent.invocation.captured', 'deployment_completed', 'deployment_failed',
  'auction_started', 'auction_bid_completed', 'auction_bid_timeout', 'auction_bid_failed',
  'auction_completed', 'auction_no_bids',
])

function isTraceRefreshEvent(event = {}) {
  const type = String(event.type ?? event.data?.event_type ?? '')
  return TRACE_REFRESH_EVENT_TYPES.has(type)
    || type.startsWith('phase.') || type.startsWith('phase_')
    || type.startsWith('workflow_node') || type.startsWith('workflow.')
    || type.startsWith('agent.delegation.') || type.startsWith('auction.')
    || type.startsWith('tool.') || type.startsWith('approval.')
    || type.startsWith('a2a_agent_') || type.startsWith('agent_invocation')
    || type.startsWith('artifact.') || type.startsWith('artifact_')
}

export function traceRefreshKey(events = []) {
  if (!Array.isArray(events) || events.length === 0) return ''
  const latest = [...events].reverse().find(isTraceRefreshEvent)
  if (!latest) return ''
  const id = latest.id ?? latest.data?.event_id ?? events.length
  const type = latest.type ?? latest.data?.event_type ?? ''
  return `${id}:${type}`
}

export function traceRefreshDelay(lastRequestAt, now = Date.now()) {
  if (!Number.isFinite(lastRequestAt)) return 0
  return Math.max(0, TRACE_REFRESH_MIN_INTERVAL_MS - Math.max(0, now - lastRequestAt))
}

export function traceProjectChanged(previousProjectId, projectId) {
  if (previousProjectId == null) return false
  return String(previousProjectId) !== String(projectId ?? '')
}

function shortNodeTypes(options) {
  const types = new Set(SHORT_TRACE_NODE_TYPES)
  if (options.includeLlm) types.add('llm_call')
  if (options.includeCheckpoints) {
    types.add('snapshot')
    types.add('rollback')
  }
  return types
}

export function visibleTraceSubgraph(trace, mode = 'full', options = {}) {
  const nodes = trace?.nodes || []
  if (mode === 'full') return nodes

  const byId = new Map(nodes.map(node => [node.id, node]))
  const allowedTypes = shortNodeTypes(options)
  const semanticNodes = nodes.filter(node => allowedTypes.has(node.type))
  const semanticIds = new Set(semanticNodes.map(node => node.id))
  const children = new Map()
  ;(trace.edges || []).filter(edge => semanticIds.has(edge.source) && semanticIds.has(edge.target))
    .forEach(edge => children.set(edge.source, [...(children.get(edge.source) || []), edge.target]))
  const hasExecutionAncestor = node => {
    let current = node
    const seen = new Set()
    while (current?.parent_id && !seen.has(current.parent_id)) {
      seen.add(current.parent_id)
      current = byId.get(current.parent_id)
      if (['input', 'task', 'agent_attempt', 'delegation'].includes(current?.type)) return true
    }
    return false
  }
  const reachable = new Set(semanticNodes
    .filter(node => node.type === 'input'
      || (node.type === 'agent_attempt' && hasExecutionAncestor(node))
      || (options.includeCheckpoints && ['snapshot', 'rollback'].includes(node.type)))
    .map(node => node.id))
  const pending = [...reachable]
  while (pending.length) {
    const sourceId = pending.shift()
    ;(children.get(sourceId) || []).forEach(targetId => {
      if (reachable.has(targetId)) return
      reachable.add(targetId)
      pending.push(targetId)
    })
  }

  return semanticNodes.filter(node => reachable.has(node.id))
}

export function shortTraceGraph(trace, options = {}) {
  const nodes = visibleTraceSubgraph(trace, 'short', options)
  const visibleIds = new Set(nodes.map(node => node.id))
  const input = nodes.find(node => node.type === 'input')
  const projectedNodes = nodes.map(node => {
    if (!['agent_attempt', 'snapshot', 'rollback'].includes(node.type)
      || !input || !node.parent_id || visibleIds.has(node.parent_id)) return node
    return { ...node, parent_id: input.id }
  })
  const edges = (trace?.edges || []).filter(edge => visibleIds.has(edge.source) && visibleIds.has(edge.target))
  const edgePairs = new Set(edges.map(edge => `${edge.source}:${edge.target}`))
  projectedNodes.forEach(node => {
    const projectedType = node.type === 'agent_attempt' ? 'starts'
      : ['snapshot', 'rollback'].includes(node.type) ? 'contains' : null
    if (!projectedType || node.parent_id !== input?.id || edgePairs.has(`${input.id}:${node.id}`)) return
    edges.push({
      id: `short:${input.id}:${node.id}:${projectedType}`, source: input.id, target: node.id,
      type: projectedType, correlation: 'inferred',
    })
  })
  return { nodes: projectedNodes, edges }
}

function descendantsOf(nodes, rootIds) {
  const children = new Map()
  nodes.forEach(node => {
    if (!node.parent_id) return
    children.set(node.parent_id, [...(children.get(node.parent_id) || []), node.id])
  })
  const hidden = new Set(rootIds)
  const pending = [...hidden]
  while (pending.length) {
    const parentId = pending.shift()
    ;(children.get(parentId) || []).forEach(childId => {
      if (hidden.has(childId)) return
      hidden.add(childId)
      pending.push(childId)
    })
  }
  return hidden
}

function filterEdges(edges, nodes) {
  const visibleIds = new Set(nodes.map(node => node.id))
  return edges.filter(edge => visibleIds.has(edge.source) && visibleIds.has(edge.target))
}

export function traceGraphForView(trace, mode = 'full', settings = {}) {
  const base = mode === 'short'
    ? shortTraceGraph(trace, {
      includeLlm: settings.enabled?.llm === true,
      includeCheckpoints: settings.enabled?.checkpoints === true,
    })
    : { nodes: trace?.nodes || [], edges: trace?.edges || [] }
  const runId = settings.runId || null
  const runScopedNodes = runId
    ? base.nodes.filter(node => node.type === 'input' || (mode === 'full' && node.type === 'project') || node.run_id === runId)
    : base.nodes
  const disabledRoots = Object.entries(TRACE_TYPE_FILTERS)
    .filter(([filter]) => settings.enabled?.[filter] === false)
    .flatMap(([, types]) => runScopedNodes.filter(node => types.has(node.type)).map(node => node.id))
  const hiddenByTypes = descendantsOf(runScopedNodes, disabledRoots)
  const afterTypes = runScopedNodes.filter(node => !hiddenByTypes.has(node.id))
  const collapsedIds = new Set(settings.collapsedIds || [])
  const hiddenByCollapse = descendantsOf(afterTypes, collapsedIds)
  collapsedIds.forEach(nodeId => hiddenByCollapse.delete(nodeId))
  const afterCollapse = afterTypes.filter(node => !hiddenByCollapse.has(node.id))
  return { nodes: afterCollapse, edges: filterEdges(base.edges, afterCollapse) }
}

export const TRACE_LEGEND = [
  ['Project', 'gray'], ['Input', 'slate'], ['Run', 'violet'], ['Phase', 'sky'], ['Workflow node', 'cyan'],
  ['Task', 'blue'], ['Auction', 'fuchsia'], ['Auction bid', 'purple'], ['Local agent', 'teal'],
  ['A2A agent', 'emerald'], ['Delegation', 'pink'], ['LLM turn', 'indigo'], ['Tool', 'amber'],
  ['Tool call', 'yellow'], ['Tool result', 'lime'], ['HITL', 'orange'], ['Snapshot', 'stone'],
  ['Rollback', 'rose'], ['Error', 'red'], ['Result', 'green'], ['Output', 'zinc'],
]

export function paletteForNode(node) {
  if (node.type === 'project') return 'gray'
  if (node.type === 'input') return 'slate'
  if (node.type === 'run') return 'violet'
  if (node.type === 'phase') return 'sky'
  if (node.type === 'workflow_node') return 'cyan'
  if (node.type === 'task') return 'blue'
  if (node.type === 'auction') return 'fuchsia'
  if (node.type === 'auction_bid') return 'purple'
  if (node.type === 'agent_attempt') return node.details?.execution_kind === 'a2a' ? 'emerald' : 'teal'
  if (node.type === 'delegation') return 'pink'
  if (node.type === 'llm_call') return 'indigo'
  if (node.type === 'tool') return 'amber'
  if (node.type === 'tool_call') return 'yellow'
  if (node.type === 'tool_result') return 'lime'
  if (node.type === 'approval') return 'orange'
  if (node.type === 'snapshot') return 'stone'
  if (node.type === 'rollback') return 'rose'
  if (node.type === 'error') return 'red'
  if (node.type === 'result') return 'green'
  if (node.type === 'output') return 'zinc'
  return 'slate'
}

export function displayStatus(node) {
  const stored = node.details?.display_status
  return ['running', 'completed', 'failed', 'unknown'].includes(stored) ? stored : 'unknown'
}

export function normalizeTraceSearch(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase()
}

// Every id field here can reach the screen masked: invocationParts()/
// TraceDetailsPanel mask the label fields directly, and the raw-JSON
// fallback (`maskBrandJson(selected.details)` in TraceTab) masks every
// string in `details`, IDs included. But the same id also reaches an
// engineer's clipboard raw — copied straight out of a Loki log line — so
// both forms go in the haystack: masked, to match what's on screen, and
// raw, so pasting the id as logged still finds the node. title/summary are
// free text, never something pasted from a log line, so they stay masked-only.
export function traceSearchText(node) {
  const details = node?.details || {}
  const ids = [
    node?.id,
    node?.run_id,
    node?.task_id,
    node?.agent_id,
    node?.tool_call_id,
    node?.workflow_node_id,
    details.run_id,
    details.task_id,
    details.agent_id,
    details.agent_name,
    details.agent_display_name,
    details.tool_call_id,
    details.workflow_node_id,
    details.source_message_id,
    details.tool_name,
    details.artifact_id,
    details.deployment_id,
  ]
  return normalizeTraceSearch([
    maskBrand(node?.title),
    maskBrand(node?.summary),
    ...ids.map((value) => maskBrand(value)),
    ...ids,
  ].filter(value => value !== undefined && value !== null && value !== '').join(' '))
}

export function findTraceMatches(nodes = [], query = '') {
  const needle = normalizeTraceSearch(query).trim()
  if (!needle) return []
  const source = Array.isArray(nodes) ? nodes : []
  return source.filter(node => traceSearchText(node).includes(needle))
}

export function visibleStatus(node) {
  const status = displayStatus(node)
  return status === 'unknown' ? null : status
}

function invocationPartsRaw(node, t) {
  const details = node.details || {}
  const status = visibleStatus(node)
  const label = (key, fallback) => t?.(key) ?? fallback
  if (node.type === 'agent_attempt') return [details.agent_name || node.title || label('projectsUi.traceNode.agent', 'Agent'), node.summary || null, status]
  if (node.type === 'delegation') return [node.title || label('projectsUi.traceTab.legend.pink', 'Delegation'), label('projectsUi.traceNode.delegated', 'delegated'), status]
  if (node.type === 'tool') return [details.agent_name || null, details.tool_name || node.title || label('projectsUi.traceTab.legend.amber', 'Tool'), status]
  if (node.type === 'input') return [label('projectsUi.traceTab.legend.slate', 'Input'), node.summary || label('projectsUi.traceTab.legend.blue', 'Task'), null]
  if (node.type === 'approval') return [label('projectsUi.traceTab.legend.orange', 'HITL'), node.summary || label('projectsUi.diagnosticDrawer.approval', 'approval'), status]
  if (node.type === 'error') return [label('projectsUi.traceTab.legend.red', 'Error'), node.summary || label('projectsUi.traceNode.failed', 'Execution failed'), 'failed']
  if (node.type === 'result') return [label('projectsUi.traceTab.legend.green', 'Result'), node.summary || null, status]
  if (node.type === 'output') return [label('projectsUi.traceTab.legend.zinc', 'Output'), node.summary || null, status]
  return [node.title || node.type, node.summary || null, status]
}

// Single choke point for both formatInvocation() and traceNodeView() below —
// masks whichever branch of invocationPartsRaw() fired, regardless of node type.
export function invocationParts(node, t) {
  return invocationPartsRaw(node, t).map((part) => (typeof part === 'string' ? maskBrand(part) : part))
}

export function formatInvocation(node, t) {
  const [primary, action, status] = invocationParts(node, t)
  return [primary, action, status && (t?.(`projects.status.${status}`, { defaultValue: status }) ?? status)].filter(Boolean).join(' · ')
}

export function invocationCountBadges(counts = {}, t) {
  return [
    ['llm', 'LLM', counts.llm_calls],
    ['tools', 'Tools', counts.tool_calls],
  ].filter(([, , count]) => Number.isFinite(count) && count > 0)
    .map(([kind, label, count]) => ({ kind, label: t?.(`projectsUi.traceNode.count.${kind}`, { count }) ?? `${label} ${count}` }))
}

export function traceNodeView(traceNode, position) {
  const [primary, action, status] = invocationParts(traceNode)
  const palette = paletteForNode(traceNode)
  return {
    id: traceNode.id,
    type: 'trace',
    position,
    data: {
      trace: traceNode, primary, action, status, palette,
      label: formatInvocation(traceNode), counts: traceNode.counts || {}, active: Boolean(traceNode.details?.active),
    },
  }
}

export function traceEdgeView(traceEdge, t) {
  const semantic = Object.hasOwn(EDGE_SEMANTICS, traceEdge.type) ? EDGE_SEMANTICS[traceEdge.type] : EDGE_SEMANTICS.starts
  const color = paletteCss[`trace-${semantic.palette}`]
  const inferred = traceEdge.correlation === 'inferred'
  const isReturn = ['returns', 'returned', 'reverted_to'].includes(traceEdge.type)
  return {
    id: traceEdge.id, source: traceEdge.source, target: traceEdge.target, type: 'smoothstep',
    label: t?.(`projectsUi.traceEdge.${traceEdge.type}`, { defaultValue: semantic.label }) ?? semantic.label,
    sourceHandle: isReturn ? 'return-source' : 'tree-source',
    targetHandle: isReturn ? 'return-target' : 'tree-target',
    pathOptions: { offset: isReturn ? 180 : 24 },
    markerEnd: { type: 'arrowclosed', color },
    style: { stroke: color, strokeWidth: 2, ...(inferred ? { strokeDasharray: '5 4' } : {}) },
    labelStyle: { fill: color, fontSize: 12, fontWeight: 600 },
    labelBgStyle: { fill: paletteCss.paper },
    data: { traceType: traceEdge.type, palette: semantic.palette },
  }
}

export const TRACE_LAYOUT_X_GAP = 280
export const TRACE_LAYOUT_Y_GAP = 150
export const TRACE_SEARCH_MIN_ZOOM = 0.7
export const TRACE_SEARCH_MAX_COLUMNS = 5
export const TRACE_SEARCH_MAX_ROWS = 6
export const TRACE_SEARCH_MAX_NODES = 30
export const TRACE_SEARCH_MAX_ZOOM = 16
const SEARCH_NODE_WIDTH = 220
const SEARCH_NODE_HEIGHT = 90

export function countSearchViewportNodes(nodes, center = {}, width = 0, height = 0, zoom = TRACE_SEARCH_MIN_ZOOM) {
  const source = Array.isArray(nodes) ? nodes : []
  const canvasWidth = Number.isFinite(width) && width > 0 ? width : 1000
  const canvasHeight = Number.isFinite(height) && height > 0 ? height : 600
  const centerX = Number.isFinite(center?.x) ? center.x : 0
  const centerY = Number.isFinite(center?.y) ? center.y : 0
  const currentZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : TRACE_SEARCH_MIN_ZOOM
  const left = centerX - canvasWidth / (2 * currentZoom)
  const right = centerX + canvasWidth / (2 * currentZoom)
  const top = centerY - canvasHeight / (2 * currentZoom)
  const bottom = centerY + canvasHeight / (2 * currentZoom)

  return source.filter(node => {
    const position = node.positionAbsolute || node.position || {}
    const x = Number.isFinite(position.x) ? position.x : 0
    const y = Number.isFinite(position.y) ? position.y : 0
    const nodeWidth = node.width || node.measured?.width || SEARCH_NODE_WIDTH
    const nodeHeight = node.height || node.measured?.height || SEARCH_NODE_HEIGHT
    return x < right && x + nodeWidth > left && y < bottom && y + nodeHeight > top
  }).length
}

export function searchViewportZoom(width = 0, height = 0, nodes = [], center = null) {
  const canvasWidth = Number.isFinite(width) && width > 0 ? width : 1000
  const canvasHeight = Number.isFinite(height) && height > 0 ? height : 600
  let zoom = Math.max(
    TRACE_SEARCH_MIN_ZOOM,
    canvasWidth / (TRACE_SEARCH_MAX_COLUMNS * TRACE_LAYOUT_X_GAP),
    canvasHeight / (TRACE_SEARCH_MAX_ROWS * TRACE_LAYOUT_Y_GAP),
  )
  if (!Array.isArray(nodes) || !center) return zoom

  while (zoom < TRACE_SEARCH_MAX_ZOOM
    && countSearchViewportNodes(nodes, center, canvasWidth, canvasHeight, zoom) > TRACE_SEARCH_MAX_NODES) {
    zoom *= 1.25
  }
  return Math.min(zoom, TRACE_SEARCH_MAX_ZOOM)
}

export function layoutTraceNodes(traceNodes) {
  const byId = new Map(traceNodes.map(node => [node.id, node]))
  const chronology = node => {
    const rawTimestamp = node.started_at || node.created_at || node.details?.started_at
    const timestamp = rawTimestamp ? Date.parse(rawTimestamp) : Number.MAX_SAFE_INTEGER
    return [
      node.type === 'input' ? 0 : 1,
      Number.isFinite(timestamp) ? timestamp : Number.MAX_SAFE_INTEGER,
      node.sequence ?? Number.MAX_SAFE_INTEGER,
      node.id,
    ]
  }
  const compare = (left, right) => {
    const [liInput, lt, ls, li] = chronology(left)
    const [riInput, rt, rs, ri] = chronology(right)
    return liInput - riInput || lt - rt || ls - rs || String(li).localeCompare(String(ri))
  }
  const children = new Map()
  traceNodes.forEach(node => {
    if (node.parent_id && byId.has(node.parent_id)) children.set(node.parent_id, [...(children.get(node.parent_id) || []), node])
  })
  children.forEach(nodes => nodes.sort(compare))
  const lanes = new Map()
  const cycleNodes = new Set()
  let nextLane = 0
  const assignLane = (node, visiting = new Set(), path = []) => {
    if (lanes.has(node.id)) return lanes.get(node.id)
    if (visiting.has(node.id)) {
      const cycleStart = path.indexOf(node.id)
      path.slice(cycleStart).forEach(id => cycleNodes.add(id))
      return nextLane++
    }
    const nextVisiting = new Set(visiting)
    nextVisiting.add(node.id)
    const nextPath = [...path, node.id]
    const childLanes = (children.get(node.id) || []).map(child => assignLane(child, nextVisiting, nextPath))
    const lane = childLanes.length ? (childLanes[0] + childLanes[childLanes.length - 1]) / 2 : nextLane++
    lanes.set(node.id, lane)
    return lane
  }
  const roots = traceNodes.filter(node => !node.parent_id || !byId.has(node.parent_id)).sort(compare)
  roots.forEach(node => assignLane(node))
  // A parent cycle has no root by definition.  Give each unvisited component
  // a deterministic lane so malformed data cannot leave nodes overlapping at
  // the origin.
  traceNodes.slice().sort(compare).forEach(node => {
    if (!lanes.has(node.id)) assignLane(node)
  })
  // Keep every member of a malformed cyclic component visible in a separate
  // deterministic lane instead of allowing the recursive fallback to overlap.
  Array.from(cycleNodes).sort((left, right) => compare(byId.get(left), byId.get(right)))
    .forEach(id => lanes.set(id, nextLane++))
  const depths = new Map()
  const depthOf = (node, visiting = new Set()) => {
    if (depths.has(node.id)) return depths.get(node.id)
    if (visiting.has(node.id)) return 0
    const nextVisiting = new Set(visiting)
    nextVisiting.add(node.id)
    const depth = node.parent_id && byId.has(node.parent_id) ? depthOf(byId.get(node.parent_id), nextVisiting) + 1 : 0
    depths.set(node.id, depth)
    return depth
  }
  const deepestWorkNode = Math.max(0, ...traceNodes.filter(node => node.type !== 'output').map(node => depthOf(node)))
  return [...traceNodes].sort(compare).map(node => traceNodeView(node, {
    x: (lanes.get(node.id) || 0) * TRACE_LAYOUT_X_GAP,
    y: (node.type === 'output' ? deepestWorkNode + 1 : depthOf(node)) * TRACE_LAYOUT_Y_GAP,
  }))
}
