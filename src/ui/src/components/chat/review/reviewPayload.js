import {isObject} from '../research/researchStage.js'

function agentOutput(data) {
  const output = data?.agent_result?.output
  if (typeof output !== 'string') return output
  try { return JSON.parse(output) } catch { return null }
}
export function ontologyResult(data) {
  const output = agentOutput(data)
  return output?.ontology ? output : data?.context_snapshot?.custom?.ontology_result
}
export function briefResult(data) {
  const output = agentOutput(data)
  if (isObject(output?.brief)) return output
  const saved = data?.context_snapshot?.custom?.news_brief
  return isObject(saved?.brief) ? saved : null
}
const isCalculatorShape = value => Array.isArray(value?.proposals) && Array.isArray(value?.gaps)
export function calculatorProposals(data) {
  const output = agentOutput(data)
  if (isCalculatorShape(output)) return output
  const saved = data?.context_snapshot?.custom?.calculator_proposals
  return isCalculatorShape(saved) ? saved : null
}
export function reviewKind(data) {
  if (data?.gate_node_id === 'approve_ontology') return 'ontology'
  if (data?.gate_node_id === 'approve_manifest' && Object.hasOwn(data?.context_snapshot?.custom || {}, 'project_attachments')) return 'manifest'
  if (data?.gate_node_id === 'approve_brief' && briefResult(data)) return 'brief'
  if (data?.gate_node_id === 'publish_report') return 'publish'
  if (data?.gate_node_id === 'approve_calculators' && calculatorProposals(data)) return 'calculators'
  return null
}
