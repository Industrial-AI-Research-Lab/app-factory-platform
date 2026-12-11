import { parseTimestamp } from '../utils_time.js'
import { maskBrand } from './brand.js'

const FINISHED_STATUSES = new Set(['completed', 'failed', 'cancelled'])
const MINUTE_MS = 60 * 1000
const HOUR_MINUTES = 60
const DAY_HOURS = 24

export function isFinishedStatus(status) {
  return FINISHED_STATUSES.has(String(status || '').toLowerCase())
}

export function formatProjectTime(value, { locale, timeZone } = {}) {
  const date = parseTimestamp(value)
  if (!date) return null
  return date.toLocaleString(locale, timeZone ? { timeZone } : undefined)
}

export function startedLabel(project, options) {
  const time = formatProjectTime(project?.created_at, options)
  if (!time) return null
  return options?.t?.('projects.timing.started', { time }) ?? `Started ${time}`
}

// Projects saved before finish times were recorded end at their last save — unless that
// save also overwrote the start time, which an equal start and last save gives away.
function finishTime(project, start) {
  const finish = parseTimestamp(project.finished_at)
  if (finish) return finish
  const lastSave = parseTimestamp(project.updated_at)
  if (!lastSave || lastSave.getTime() === start.getTime()) return null
  return lastSave
}

function formatDuration(ms, t) {
  const unit = (value, suffix) => t?.(`projects.timing.${suffix}`, { value }) ?? `${value} ${suffix}`
  const minutes = Math.floor(ms / MINUTE_MS)
  if (minutes < 1) return t?.('projects.timing.underMinute') ?? '< 1 min'
  if (minutes < HOUR_MINUTES) return unit(minutes, 'min')
  const hours = Math.floor(minutes / HOUR_MINUTES)
  if (hours < DAY_HOURS) {
    const extraMinutes = minutes % HOUR_MINUTES
    return extraMinutes ? `${unit(hours, 'h')} ${unit(extraMinutes, 'min')}` : unit(hours, 'h')
  }
  const days = Math.floor(hours / DAY_HOURS)
  const extraHours = hours % DAY_HOURS
  return extraHours ? `${unit(days, 'd')} ${unit(extraHours, 'h')}` : unit(days, 'd')
}

export function ranLabel(project, t) {
  if (!isFinishedStatus(project?.status)) return null
  const start = parseTimestamp(project.created_at)
  const finish = start && finishTime(project, start)
  const duration = !finish || finish < start ? '—' : formatDuration(finish - start, t)
  return t?.('projects.timing.ran', { duration }) ?? `Ran ${duration}`
}

export function authorLabel(project) {
  const name = String(project?.creator?.name || '').trim()
  return maskBrand(name) || '—'
}

export function projectCountLabel(loaded, total, t) {
  const count = Number.isFinite(total) ? total : loaded
  if (t) return loaded < count
    ? t('projectsUi.projects.listCount', { count, shown: loaded })
    : t('projectsUi.projects.count', { count })
  const noun = count === 1 ? 'project' : 'projects'
  return loaded < count ? `Showing ${loaded} of ${count} ${noun}` : `${count} ${noun}`
}

// Tenant users are linked only to their own tenant's workflows, never to shared system
// ones, which the builder is not meant to open for them; root is linked to any.
function opensInBuilder(project, viewer) {
  if (viewer?.role === 'root') return true
  return Boolean(viewer?.tenant_id) && project.resolved_workflow_tenant_id === viewer.tenant_id
}

export function workflowItem(project, viewer, t) {
  const name = project?.workflow_name
  if (!project?.workflow_id && !name) return null
  const workflowId = project.resolved_workflow_id
  if (!workflowId) {
    if (name) return { name: maskBrand(name), href: null }
    return { name: t?.('projects.launch.deleted') ?? '(deleted)', href: null }
  }
  return {
    name: maskBrand(name),
    href: opensInBuilder(project, viewer)
      ? `/workflow-builder?workflow=${encodeURIComponent(workflowId)}`
      : null,
  }
}

export function runConfigOrModel(project, t, modelUnavailable = false) {
  if (project?.run_config_id) {
    // model_id is a vendor model id, never user-controlled free text — stays raw
    // (same rule eventFacets.js/eventEnrichment.js apply to it elsewhere).
    return {
      label: t?.('projects.runConfig') ?? 'Run config',
      value: maskBrand(project.run_config_name) || (t?.('projects.launch.deleted') ?? '(deleted)'),
    }
  }
  if (project?.model_id) return {
    label: t?.('projects.model') ?? 'Model',
    value: `${project.model_id}${modelUnavailable ? ` · ${t?.('models.unavailable') ?? 'Unavailable'}` : ''}`,
  }
  return null
}

const APPROVAL_LABELS = new Map([
  ['human', 'Human approval'],
  ['auto', 'Auto-approve'],
])

export function approvalLabel(mode, t) {
  const label = APPROVAL_LABELS.get(mode)
  return label ? (t?.(`projects.launch.approvalMode.${mode}`) ?? label) : null
}

export function restartedFrom(project) {
  const source = project?.restarted_from
  if (!source?.project_id) return null
  return {
    // project_id (the fallback) is a wire id, never masked, same as elsewhere.
    title: maskBrand(source.title) || source.project_id,
    href: `/monitor/${encodeURIComponent(source.project_id)}`,
  }
}
