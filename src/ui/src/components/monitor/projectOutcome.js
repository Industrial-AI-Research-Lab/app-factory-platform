import { isFinishedStatus } from '../../utils/projectLaunch.js'

const FINISHED = new Set(['completed', 'failed', 'cancelled'])
// Nothing runs in these: a new project before its first phase, or one waiting for a message after a revert.
const BETWEEN_RUNS = new Set(['initialized', 'idle'])
const EXCERPT_CHARS = 320
// The band reads only this much of an answer: parsing a multi-megabyte answer would stall the page.
const EXCERPT_SCAN_CHARS = EXCERPT_CHARS * 16
// Agents emphasise only with asterisks; their underscores belong to names like __init__ and final_state.
const BOLD = /(^|[^\w*])\*\*(?=\S)(.+?)(?<=\S)\*\*(?=[^\w*]|$)/g
const ITALIC = /(^|[^\w*])\*(?=\S)(.+?)(?<=\S)\*(?=[^\w*]|$)/g

function finiteOrNull(value) {
  return Number.isFinite(value) ? value : null
}

export function spendLabel(project, t, formatUsd) {
  if (!isFinishedStatus(project?.status)) return null

  const limit = finiteOrNull(project?.spend_limit_usd)
  const known = finiteOrNull(project?.known_total_usd)
  const unknown = finiteOrNull(project?.unknown_count)

  if (project?.spend_summary_available === false) {
    if (project?.spend_stopped === false && limit == null) return null
    if (limit == null) return t('projects.outcome.spendUnavailableNoLimit')
    return t('projects.outcome.spendUnavailable', { limit: formatUsd(limit) })
  }

  const limitText = limit != null ? formatUsd(limit) : t('projects.outcome.spendNoLimit')
  if (limit == null && known == null && unknown == null) return null
  if (limit == null && known === 0 && (unknown ?? 0) === 0) return null
  return t('projects.outcome.spend', {
    limit: limitText,
    known: known != null ? formatUsd(known) : '—',
    unknown: unknown ?? 0,
  })
}

function plainText(line) {
  return line
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(BOLD, '$1$2')
    .replace(ITALIC, '$1$2')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/<[^>]+>/g, '')
    .trim()
}

export function projectState({ project, pendingApproval } = {}) {
  if (!project) return 'loading'
  const status = String(project.status || '').trim().toLowerCase()
  if (FINISHED.has(status)) return status
  if (pendingApproval) return 'waiting'
  if (BETWEEN_RUNS.has(status)) return 'ready'
  return 'running'
}

export function finalAnswer(messages) {
  if (!Array.isArray(messages)) return null
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i]
    if (message?.type === 'assistant' && typeof message.content === 'string' && message.content.trim()) return message
  }
  return null
}

const READ_BY_PEOPLE = new Set(['user', 'assistant', 'approval'])

export function conversationCount(messages) {
  return Array.isArray(messages) ? messages.filter((m) => READ_BY_PEOPLE.has(m?.type)).length : 0
}

// Superseded and cancelled gates closed without anyone deciding them.
const DECIDED = new Set(['approved', 'rejected'])

export function decidedApprovals(messages) {
  return Array.isArray(messages) ? messages.filter((m) => m?.type === 'approval' && DECIDED.has(m.status)).length : 0
}

export function defaultTab(state, { composerDraft = '' } = {}) {
  if (composerDraft) return 'conversation'
  return state === 'completed' ? 'answer' : 'conversation'
}

export function projectFailure(events, rawStoppedReason) {
  if (Array.isArray(events)) {
    for (let i = events.length - 1; i >= 0; i -= 1) {
      if (events[i]?.type !== 'project_failed') continue
      const { error, error_type: type } = events[i].data ?? {}
      const detail = typeof error === 'string' && error.trim() ? error : null
      const errorType = typeof type === 'string' && type.trim() ? type : null
      if (detail || errorType) return { detail, errorType }
    }
  }
  return typeof rawStoppedReason === 'string' && rawStoppedReason.trim()
    ? { detail: rawStoppedReason, errorType: null }
    : null
}

function timeoutSummary(t, match) {
  const seconds = Number(match[1])
  if (seconds >= 60 && seconds % 60 === 0) {
    return t('projectsUi.outcome.failure.timeoutMinutes', { count: seconds / 60 })
  }
  return t('projectsUi.outcome.failure.timeoutSeconds', { count: seconds })
}

// The failure kinds production runs actually end with; any other error stays generic rather than guessed at.
const FAILURE_KINDS = [
  [/^external_tool_outcome_unknown/, 'projectsUi.outcome.failure.externalTool'],
  [/still rejecting after|^Validation failed/, 'projectsUi.outcome.failure.validation'],
  [/LLM call failed|Error code: 5\d\d|Request timed out|Gateway Time-out|upstream_credentials_exhausted/, 'projectsUi.outcome.failure.modelService'],
  [/exceeded run_timeout_seconds=(\d+)/, timeoutSummary],
  [/No agent found with type|No agent could handle phase|failed preflight/, 'projectsUi.outcome.failure.agentOrServer'],
  [/did not satisfy writes contract/, 'projectsUi.outcome.failure.missingData'],
]

const CODED_FAILURES = new Map([
  ['invalid_workflow', 'projectsUi.outcome.failure.invalidWorkflow'],
  ['configuration_error', 'projectsUi.outcome.failure.configuration'],
  ['checkpoint_workflow_ambiguous', 'projectsUi.outcome.failure.ambiguousCheckpoint'],
  ['a2a_preflight_failed', 'projectsUi.outcome.failure.externalAgentPreflight'],
  ['writes_contract_violation', 'projectsUi.outcome.failure.missingData'],
  ['execution_failed', 'projectsUi.outcome.failure.execution'],
])

export function failureSummary(failure, t) {
  const { detail, errorType } = failure ?? {}
  if (errorType) {
    const key = CODED_FAILURES.get(errorType)
    return key ? t(key) : null
  }
  if (typeof detail !== 'string') return null
  for (const [pattern, summary] of FAILURE_KINDS) {
    const match = detail.match(pattern)
    if (match) return typeof summary === 'function' ? summary(t, match) : t(summary)
  }
  return null
}

export function progressOf(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null
  return {
    done: rows.filter((row) => row?.status === 'completed').length,
    failed: rows.filter((row) => row?.status === 'failed').length,
    total: rows.length,
  }
}

// Workflows that write their answer to a file use these names; urban runs write reports/final-answer.md.
const REPORT_NAMES = ['final-answer.md', 'final_answer.md', 'final-report.md', 'final_report.md', 'answer.md']

export function finalReport(files) {
  if (!Array.isArray(files)) return null
  for (const name of REPORT_NAMES) {
    const report = files.find((file) => {
      const base = String(file?.path || '').split('/').pop().toLowerCase()
      return base === name && typeof file.content === 'string' && file.content.trim()
    })
    if (report) return report
  }
  return null
}

// A Markdown answer may open with a link, so "[" counts as data only when it parses as a JSON array.
function isStructuredData(text) {
  if (text.startsWith('{')) return true
  if (!text.startsWith('[')) return false
  try {
    return Array.isArray(JSON.parse(text))
  } catch {
    return false
  }
}

export function answerExcerpt(content, max = EXCERPT_CHARS) {
  if (typeof content !== 'string' || !content.trim()) return ''
  if (isStructuredData(content.trim())) return ''
  const body = []
  const headings = []
  let inFence = false
  for (const raw of content.slice(0, EXCERPT_SCAN_CHARS).split('\n')) {
    const line = raw.trim()
    if (/^(```|~~~)/.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence || !line || line.startsWith('|')) continue
    const heading = line.match(/^#{1,6}\s+(.*)$/)
    if (heading) {
      headings.push(plainText(heading[1]))
      continue
    }
    const text = plainText(line.replace(/^(>\s?)+/, '').replace(/^([-*+]|\d+[.)])\s+/, ''))
    if (text) body.push(text)
  }
  const text = (body.length ? body : headings).join(' ').replace(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:—-]+$/, '')}…`
}
