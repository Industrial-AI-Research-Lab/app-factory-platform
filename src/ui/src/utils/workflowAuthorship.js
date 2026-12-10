import { parseTimestamp } from '../utils_time.js'

const DASH = '—'

function authorLabel(display, t) {
  if (!display || typeof display !== 'object') return DASH
  switch (display.kind) {
    case 'user':
      return display.name || DASH
    case 'platform_admin':
      return t('workflowUi.editor.platformAdmin', { defaultValue: 'Platform admin' })
    case 'system':
      return t('workflowUi.editor.system', { defaultValue: 'System' })
    default:
      return DASH
  }
}

function dayLabel(value) {
  const d = parseTimestamp(value)
  if (!d) return DASH
  return d.toLocaleDateString()
}

export function workflowAuthorshipLine(workflow, { t = (_, options) => options.defaultValue, formatDate = dayLabel } = {}) {
  if (!workflow) return null
  const createdBy = authorLabel(workflow.created_by_display, t)
  const editedBy = authorLabel(workflow.updated_by_display, t)
  const createdOn = formatDate(workflow.created_at, { dateStyle: 'short' }) || DASH
  const editedOn = formatDate(workflow.updated_at, { dateStyle: 'short' }) || DASH
  return t('workflowUi.editor.authorship', {
    createdBy, editedBy, createdOn, editedOn,
    defaultValue: `Created by ${createdBy}, ${createdOn} · Edited by ${editedBy}, ${editedOn}`,
  })
}
