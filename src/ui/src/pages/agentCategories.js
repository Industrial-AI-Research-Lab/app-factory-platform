import { maskBrand } from '../utils/brand.js'

export const AGENT_CATEGORY_UNASSIGNED = '__unassigned__'
export const UNCATEGORIZED_LABEL = 'Uncategorized'

const SEARCH_FIELDS = [
  'id', 'name', 'display_name', 'description', 'short_description', 'long_description', 'type',
]

export function agentCategoryKey(agent) {
  const category = String(agent?.category ?? '').trim()
  return category || AGENT_CATEGORY_UNASSIGNED
}

// Search runs over the text the card shows, so values are brand-masked before matching.
const searchValues = agent => SEARCH_FIELDS.map(field => maskBrand(String(agent?.[field] ?? '')).toLowerCase())

// Lists group, filter and search by the values last saved: judging by the fields being
// typed would move the open card to another group, or out of the list, on every keystroke.
export const savedListFields = agent => ({
  _savedCategory: agent?.category || '',
  _savedSearchValues: searchValues(agent),
})

// A stored "" means the category was cleared on purpose, so the seed and the tenant-copy
// backfill never fill it; an update must not write "" back for a category nobody touched.
export function omitUnchangedCategory(body, agent) {
  if (agent?._isNew || (agent?.category || '') !== (agent?._savedCategory || '')) return body
  const rest = { ...body }
  delete rest.category
  return rest
}

const listedCategoryKey = agent => agentCategoryKey(
  agent && '_savedCategory' in agent ? { category: agent._savedCategory } : agent,
)

const listedSearchValues = agent => (
  Array.isArray(agent?._savedSearchValues) ? agent._savedSearchValues : searchValues(agent)
)

// Labels are display-only, so they are masked here; keys and option values are the
// raw saved category and stay comparable with what the datalist types back.
const categoryLabel = key => (key === AGENT_CATEGORY_UNASSIGNED ? UNCATEGORIZED_LABEL : maskBrand(key))

const compareCategoryKeys = (a, b) => {
  if (a === b) return 0
  if (a === AGENT_CATEGORY_UNASSIGNED) return 1
  if (b === AGENT_CATEGORY_UNASSIGNED) return -1
  const byLower = a.toLowerCase().localeCompare(b.toLowerCase())
  return byLower || (a < b ? -1 : 1)
}

function agentMatchesSearch(agent, needle) {
  if (!needle) return true
  const key = listedCategoryKey(agent)
  return (key !== AGENT_CATEGORY_UNASSIGNED && maskBrand(key).toLowerCase().includes(needle))
    || listedSearchValues(agent).some(value => value.includes(needle))
}

function groupSavedAgents(agents) {
  const groups = new Map()
  for (const agent of agents) {
    if (agent?._isNew) continue
    const key = listedCategoryKey(agent)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(agent)
  }
  return groups
}

/**
 * Flat render rows: unsaved agents first (never filtered, so a draft cannot vanish
 * while it is being typed), then one header row per category followed by its agents.
 */
export function buildAgentListRows(agents, { search = '', category = '', collapsed = new Set() } = {}) {
  const list = Array.isArray(agents) ? agents : []
  const needle = String(search || '').trim().toLowerCase()
  const categoryFilter = String(category || '').trim()

  const rows = list.filter(agent => agent?._isNew).map(agent => ({ kind: 'agent', agent }))
  const groups = groupSavedAgents(list)
  for (const key of [...groups.keys()].sort(compareCategoryKeys)) {
    if (categoryFilter && key !== categoryFilter) continue
    const matching = groups.get(key).filter(agent => agentMatchesSearch(agent, needle))
    if (!matching.length) continue
    const isCollapsed = collapsed.has(key)
    rows.push({ kind: 'group', key, label: categoryLabel(key), count: matching.length, collapsed: isCollapsed })
    if (!isCollapsed) rows.push(...matching.map(agent => ({ kind: 'agent', agent })))
  }
  return rows
}

export function agentCategoryFilterOptions(agents) {
  const list = Array.isArray(agents) ? agents : []
  return [...groupSavedAgents(list).keys()]
    .sort(compareCategoryKeys)
    .map(key => ({ value: key, label: categoryLabel(key) }))
}

export const activeAgentCategoryFilter = (options, stored) => (
  (Array.isArray(options) ? options : []).some(o => o.value === stored) ? stored : ''
)

export function agentCategorySuggestions(agents, fetchedCategories) {
  const values = [
    ...(Array.isArray(agents) ? agents : []).filter(agent => !agent?._isNew).map(listedCategoryKey),
    ...(Array.isArray(fetchedCategories) ? fetchedCategories : []),
  ]
  const keys = new Set(values.map(value => agentCategoryKey({ category: value })))
  keys.delete(AGENT_CATEGORY_UNASSIGNED)
  return [...keys].sort(compareCategoryKeys)
}
