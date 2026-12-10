import { maskBrand } from './brand.js'
import { isFinishedStatus } from './projectLaunch.js'

export const PROJECT_STATES = ['unfinished', 'finished', 'all']
export const PROJECT_PAGE_SIZE = 100

export function readProjectFilters(searchParams) {
  const state = searchParams.get('state')
  return {
    workflow: searchParams.get('workflow') || '',
    state: PROJECT_STATES.includes(state) ? state : 'all',
    q: searchParams.get('q') || '',
  }
}

export function writeProjectFilters({ workflow, state, q }) {
  const params = new URLSearchParams()
  if (workflow) params.set('workflow', workflow)
  if (state && state !== 'all') params.set('state', state)
  if (q && q.trim()) params.set('q', q.trim())
  return params
}

function filterParams({ workflow, q }, params) {
  if (workflow) params.set('runs_workflow', workflow)
  if (q && q.trim()) params.set('q', q.trim())
  return params
}

export function projectListPath(filters, { offset = 0, limit = PROJECT_PAGE_SIZE } = {}) {
  const params = filterParams(filters, new URLSearchParams({ limit: String(limit), offset: String(offset) }))
  if (filters.state === 'unfinished' || filters.state === 'finished') {
    params.set('finished', String(filters.state === 'finished'))
  }
  return `/projects?${params}`
}

export function projectCountsPath(filters) {
  const query = filterParams(filters, new URLSearchParams()).toString()
  return query ? `/projects/meta?${query}` : '/projects/meta'
}

export function stateCounts(byStatus) {
  const counts = { unfinished: 0, finished: 0, all: 0 }
  for (const [status, count] of Object.entries(byStatus || {})) {
    counts[isFinishedStatus(status) ? 'finished' : 'unfinished'] += count
    counts.all += count
  }
  return counts
}

export function workflowOptions(workflows, { withTenant = false } = {}) {
  return workflows
    .filter((workflow) => workflow?.id)
    .map((workflow) => {
      const name = maskBrand(workflow.display_name || workflow.name || workflow.id)
      const label = withTenant && workflow.tenant_id ? `${name} · ${workflow.tenant_id}` : name
      return { id: workflow.id, label }
    })
    .sort((a, b) => a.label.localeCompare(b.label))
}

export function workflowProjectsHref(workflowId, state = 'all') {
  return `/projects?${writeProjectFilters({ workflow: workflowId, state, q: '' })}`
}

export async function closeProjects(ids, closeOne, { concurrency = 4, onProgress, describeError = (error) => String(error?.message || error) } = {}) {
  const closed = []
  const failed = []
  let next = 0
  let finished = 0
  const worker = async () => {
    while (next < ids.length) {
      const id = ids[next]
      next += 1
      try {
        await closeOne(id)
        closed.push(id)
      } catch (err) {
        failed.push({ id, error: describeError(err) })
      }
      finished += 1
      onProgress?.(finished)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, worker))
  return { closed, failed }
}
