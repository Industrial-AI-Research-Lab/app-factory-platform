import {ontologyElements} from './ontologyGraphData.js'

function index(document) {
  const result = new Map()
  for (const element of ontologyElements(document)) {
    const {properties, condition_properties, ...value} = element
    result.set(`${element.kind}:${element.id}`, value)
    for (const property of properties || condition_properties || [])
      result.set(`property:${property.id}`, {kind: 'property', ...property, owner: element.id})
  }
  for (const item of document.coverage)
    result.set(`coverage:${item.question_id}`, {kind: 'coverage', id: item.question_id,
      schema_element_ids: [...item.schema_element_ids].sort()})
  return result
}
export function diffOntology(previous, current) {
  const before = index(previous), after = index(current), changes = []
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(key), b = after.get(key), item = b || a
    if (!a || !b) changes.push({kind: item.kind, id: item.id, change: a ? 'removed' : 'added', path: '', before: a, after: b})
    else for (const path of new Set([...Object.keys(a), ...Object.keys(b)]))
      if (JSON.stringify(a[path]) !== JSON.stringify(b[path]))
        changes.push({kind: item.kind, id: item.id, change: 'modified', path, before: a[path], after: b[path]})
  }
  return changes
}
