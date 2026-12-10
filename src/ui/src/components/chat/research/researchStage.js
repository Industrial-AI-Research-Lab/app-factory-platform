export const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
export const isValueRef = value => isObject(value) && Object.hasOwn(value, '$value_ref')
const isText = value => typeof value === 'string'
const isTextOrRef = value => isText(value) || isValueRef(value)
const isList = (value, item) => Array.isArray(value) && value.every(item)
const isTextList = value => isList(value, isText)
const isObjectList = value => isList(value, isObject)
const optional = (value, check) => value === undefined || check(value)
const isLimitations = value => isTextOrRef(value) || isTextList(value)
const succeeded = payload => payload.status === 'ok'
const isFailedReport = report => isObject(report) && report.outcome === 'failed' && isText(report.code) && isText(report.message)
const hasDecisions = payload => isObject(payload.decisions) &&
  isObjectList(payload.decisions.publications) && isObjectList(payload.decisions.events)

export const stageMatchers = {
  news_final: p => succeeded(p) && isObject(p.brief) && isObject(p.snapshot) && hasDecisions(p) &&
    isObjectList(p.reviewer_findings) && isObject(p.critique) && isObject(p.final_result) && isLimitations(p.limitations),
  news_snapshot: p => succeeded(p) && isObject(p.brief) && isObject(p.snapshot) && hasDecisions(p) && isLimitations(p.limitations),
  news_review: p => succeeded(p) && isTextOrRef(p.snapshot_sha256) && isObjectList(p.findings) &&
    isObjectList(p.date_assessments) && isObjectList(p.reviewed_events) && isLimitations(p.limitations),
  report_exports: p => succeeded(p) && isObject(p.template) && isObject(p.formats) &&
    (isValueRef(p.formats) || Object.values(p.formats).every(isObject)) && optional(p.limitations, isLimitations),
  knowledge_extraction: p => p.status !== 'error' && Number.isInteger(p.manifest_total) && p.manifest_total > 0 && isTextList(p.processed) &&
    isObjectList(p.batches) && isObjectList(p.source_coverage) && Number.isInteger(p.pass_index) && optional(p.limitations, isLimitations),
  knowledge_collection: p => succeeded(p) && isObject(p.approved_ontology) && isObject(p.collection) &&
    isObject(p.collection.counts) && isObject(p.inspection) && optional(p.limitations, isLimitations) &&
    optional(p.source_coverage, isObjectList) && optional(p.fact_batches, isObjectList),
  knowledge_analysis: p => succeeded(p) && isTextOrRef(p.collection_sha256) && isObjectList(p.answers) &&
    isObjectList(p.query_results) && optional(p.limitations, isLimitations),
  knowledge_followup: p => succeeded(p) && p.kind === 'knowledge_followup' && isText(p.question) && isText(p.answer) &&
    isTextOrRef(p.collection_sha256) && isObjectList(p.queries),
  knowledge_calculator_proposals: p => succeeded(p) && isTextOrRef(p.collection_sha256) && isObjectList(p.proposals) &&
    isObjectList(p.gaps) && optional(p.limitations, isLimitations),
  knowledge_calculators: p => succeeded(p) && isTextOrRef(p.collection_sha256) && isObjectList(p.calculators) &&
    isObjectList(p.rejected) && isObject(p.calculator_sha256s) && optional(p.limitations, isLimitations),
  stage_failure: p => (p.status === 'error' && isLimitations(p.limitations) && optional(p.reason, isText)) ||
    isFailedReport(p.task_report),
}

// A finalized news result also satisfies the snapshot schema, so it must be tried first.
const KIND_ORDER = Object.keys(stageMatchers)

const PHASE_KINDS = {
  news_research_snapshot: ['news_snapshot', 'stage_failure'],
  news_review_snapshot: ['news_review', 'stage_failure'],
  news_finalize_result: ['news_final', 'stage_failure'],
  news_render_report: ['report_exports', 'stage_failure'],
  knowledge_build_collection: ['knowledge_collection', 'stage_failure'],
  knowledge_extract_facts: ['knowledge_extraction', 'stage_failure'],
  knowledge_assemble_collection: ['knowledge_collection', 'stage_failure'],
  knowledge_analyze_collection: ['knowledge_analysis', 'stage_failure'],
  knowledge_design_calculators: ['knowledge_calculator_proposals', 'stage_failure'],
  knowledge_build_calculators: ['knowledge_calculators', 'stage_failure'],
  knowledge_render_report: ['report_exports', 'stage_failure'],
  knowledge_collection_followup: ['knowledge_followup'],
}

// Agents sometimes wrap a phase result in its output_save_key; the saved context
// keeps the inner object, so the card has to match that object too.
const SAVE_KEYS = new Set([
  'extraction_progress', 'ontology_result', 'collection_result', 'analysis_result',
  'calculator_proposals', 'calculator_result', 'report_result',
])

function unwrapEnvelope(payload) {
  const keys = Object.keys(payload)
  return keys.length === 1 && SAVE_KEYS.has(keys[0]) && isObject(payload[keys[0]]) ? payload[keys[0]] : payload
}

// Whole-message JSON only: the generic card parser also slices JSON out of prose,
// and a prose answer must never turn into a stage card.
function parseContent(content) {
  if (isObject(content)) return content
  if (typeof content !== 'string') return null
  try {
    const parsed = JSON.parse(content)
    return isObject(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function researchStageOf(message) {
  const parsed = parseContent(message?.content)
  if (!parsed) return null
  const payload = unwrapEnvelope(parsed)
  const taskType = message?.data?.task_type
  const allowed = isText(taskType) && Object.hasOwn(PHASE_KINDS, taskType) ? PHASE_KINDS[taskType] : KIND_ORDER
  const kind = KIND_ORDER.find(candidate => allowed.includes(candidate) && stageMatchers[candidate](payload))
  return kind ? {kind, payload} : null
}
