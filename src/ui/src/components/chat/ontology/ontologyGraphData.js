export function ontologyElements(document) {
  return [
    ...document.entity_types.map(value => ({kind: 'entity', ...value})),
    ...document.relation_types.map(value => ({kind: 'relation', ...value})),
    ...document.observation_types.map(value => ({kind: 'observation', ...value})),
  ]
}
const ROW = 145
const node = (kind, value, x, row) => ({id: `${kind}:${value.id}`, data: {label: value.label, kind},
  position: {x, y: row * ROW}, type: 'default', sourcePosition: 'right', targetPosition: 'left'})
export function buildOntologyGraph(document) {
  const nodes = []
  let row = 0
  for (const entity of document.entity_types) {
    const observations = document.observation_types.filter(value => value.subject_type === entity.id)
    nodes.push(node('entity', entity, 40, row))
    observations.forEach((value, i) => nodes.push(node('observation', value, 430, row + i)))
    row += Math.max(1, observations.length)
  }
  const edges = [
    ...document.relation_types.map(value => ({id: `relation:${value.id}`, source: `entity:${value.source_type}`,
      target: `entity:${value.target_type}`, label: value.label, type: value.source_type === value.target_type ? 'selfLoop' : 'relation'})),
    ...document.observation_types.map(value => ({id: `subject:${value.id}`, source: `entity:${value.subject_type}`,
      target: `observation:${value.id}`, label: 'Наблюдение', style: {strokeDasharray: '5 5'}})),
  ]
  const groups = new Map()
  for (const edge of edges) {
    const key = JSON.stringify([edge.source, edge.target])
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(edge)
  }
  for (const peers of groups.values()) peers.forEach((edge, lane) => {
    edge.data = {offset: (lane - (peers.length - 1) / 2) * 48, loopHeight: 120 + lane * 48}
  })
  return {nodes, edges}
}
export function selectCoverage(document, questionId) {
  const ids = new Set(document.coverage.find(item => item.question_id === questionId)?.schema_element_ids || [])
  const nodeIds = new Set(), edgeIds = [], propertyIds = []
  for (const element of ontologyElements(document)) {
    const key = `${element.kind}:${element.id}`
    if (ids.has(element.id)) {
      if (element.kind === 'relation') {
        edgeIds.push(key); nodeIds.add(`entity:${element.source_type}`); nodeIds.add(`entity:${element.target_type}`)
      } else nodeIds.add(key)
    }
    for (const property of element.properties || element.condition_properties || [])
      if (ids.has(property.id)) { propertyIds.push(property.id); nodeIds.add(key) }
  }
  return {nodeIds: [...nodeIds], edgeIds, propertyIds}
}
