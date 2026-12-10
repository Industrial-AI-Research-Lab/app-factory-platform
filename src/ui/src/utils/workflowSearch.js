import { maskBrand } from './brand.js'
import { entityLongDescription, entityShortDescription } from './entity_descriptions.js'
import { ROOT_TENANT_ID, SYSTEM_TENANT_ID, workflowTenantLabel } from './workflowTenantScope.js'

const WORD_SEPARATORS = /[\s_\-./]+/
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u
const LONG_DESCRIPTION_RANK = 5
const collator = new Intl.Collator(['en', 'ru'], { sensitivity: 'base', numeric: true })

// Character by character so a folded string keeps the original's length: match offsets
// found in the folded text then mark the same characters in the shown text.
function fold(text) {
  let folded = ''
  for (const char of String(text ?? '')) {
    const lower = char.toLowerCase()
    folded += lower.length !== char.length ? char : lower === 'ё' ? 'е' : lower
  }
  return folded
}

export function searchTokens(query) {
  return [...new Set(fold(query).split(WORD_SEPARATORS).filter(Boolean))]
}

export function workflowSearchView(workflow) {
  const shownName = maskBrand(String(workflow.display_name || workflow.name || ''))
  const wireName = maskBrand(String(workflow.name || ''))
  return {
    shownName,
    wireName,
    showWireName: Boolean(workflow.display_name) && workflow.display_name !== workflow.name,
    shortDescription: maskBrand(entityShortDescription(workflow)),
    longDescription: maskBrand(entityLongDescription(workflow)),
  }
}

function startsWord(text, index) {
  return index === 0 || !LETTER_OR_DIGIT.test(text[index - 1])
}

function nameRank(name, token) {
  let best = null
  for (let at = name.indexOf(token); at !== -1; at = name.indexOf(token, at + 1)) {
    if (at === 0) return 0
    best = startsWord(name, at) ? 1 : best ?? 2
  }
  return best
}

function tokenRank(folded, token) {
  const inName = nameRank(folded.shownName, token)
  if (inName !== null) return inName
  if (folded.wireName.includes(token)) return 3
  if (folded.shortDescription.includes(token)) return 4
  if (folded.longDescription.includes(token)) return LONG_DESCRIPTION_RANK
  return null
}

function alphabetical(a, b) {
  return collator.compare(a.view.shownName, b.view.shownName)
    || collator.compare(a.view.wireName, b.view.wireName)
    || collator.compare(workflowTenantLabel(a.workflow.tenant_id), workflowTenantLabel(b.workflow.tenant_id))
}

export function searchWorkflows(workflows, query) {
  const tokens = searchTokens(query)
  const rows = []
  for (const workflow of workflows || []) {
    const view = workflowSearchView(workflow)
    const folded = {
      shownName: fold(view.shownName),
      wireName: fold(view.wireName),
      shortDescription: fold(view.shortDescription),
      longDescription: fold(view.longDescription),
    }
    let score = 0
    let longOnlyToken = null
    const matched = tokens.every(token => {
      const rank = tokenRank(folded, token)
      if (rank === null) return false
      score += rank
      if (rank === LONG_DESCRIPTION_RANK && longOnlyToken === null) longOnlyToken = token
      return true
    })
    if (matched) rows.push({ workflow, view, score, longOnlyToken })
  }
  return rows.sort((a, b) => a.score - b.score || alphabetical(a, b))
}

function tenantGroupOrder(tenantId) {
  if (tenantId === ROOT_TENANT_ID) return 0
  if (tenantId === SYSTEM_TENANT_ID) return 2
  return 1
}

function groupRowsByTenant(rows) {
  const groups = new Map()
  for (const row of rows) {
    const tenantId = row.workflow.tenant_id || null
    if (!groups.has(tenantId)) groups.set(tenantId, { tenantId, label: workflowTenantLabel(tenantId), rows: [] })
    groups.get(tenantId).rows.push(row)
  }
  return [...groups.values()].sort((a, b) =>
    tenantGroupOrder(a.tenantId) - tenantGroupOrder(b.tenantId) || collator.compare(a.label, b.label))
}

export function workflowPickerModel(workflows, query, { groupByTenant }) {
  const tokens = searchTokens(query)
  const rows = searchWorkflows(workflows, query)
  const groups = groupByTenant && tokens.length === 0 ? groupRowsByTenant(rows) : []
  const grouped = groups.length > 1 ? groups : null
  return {
    tokens,
    rows: grouped ? grouped.flatMap(group => group.rows) : rows,
    groups: grouped,
    total: (workflows || []).length,
  }
}

export const pickerOptionId = (idBase, index) => `${idBase}-option-${index}`

export function highlightSegments(text, tokens) {
  const shown = String(text ?? '')
  if (!shown) return []
  const folded = fold(shown)
  const ranges = []
  for (const token of tokens) {
    for (let at = folded.indexOf(token); at !== -1; at = folded.indexOf(token, at + token.length)) {
      ranges.push([at, at + token.length])
    }
  }
  ranges.sort((a, b) => a[0] - b[0])
  const merged = []
  for (const [start, end] of ranges) {
    const last = merged[merged.length - 1]
    if (last && start <= last[1]) last[1] = Math.max(last[1], end)
    else merged.push([start, end])
  }
  const segments = []
  let cursor = 0
  for (const [start, end] of merged) {
    if (start > cursor) segments.push({ text: shown.slice(cursor, start), hit: false })
    segments.push({ text: shown.slice(start, end), hit: true })
    cursor = end
  }
  if (cursor < shown.length) segments.push({ text: shown.slice(cursor), hit: false })
  return segments
}

const EXCERPT_LEAD_IN = 18
const EXCERPT_TAIL = 120

// The row shows one truncated line, so a hit centred in its excerpt would fall off the right edge.
export function longDescriptionExcerpt(text, token) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim()
  const at = fold(flat).indexOf(token)
  if (at === -1) return flat.slice(0, EXCERPT_LEAD_IN + EXCERPT_TAIL)
  let start = Math.max(0, at - EXCERPT_LEAD_IN)
  let end = Math.min(flat.length, at + token.length + EXCERPT_TAIL)
  if (start > 0) {
    const space = flat.indexOf(' ', start)
    if (space !== -1 && space < at) start = space + 1
  }
  if (end < flat.length) {
    const space = flat.lastIndexOf(' ', end)
    if (space > at + token.length) end = space
  }
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`
}
