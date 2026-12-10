import { maskBrand } from './brand.js'

/** Used until GET /settings/upload-limits answers, and if it fails. */
export const DEFAULT_MAX_ATTACHMENT_FILES = 10
export const DEFAULT_MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024

/** The formats the backend shows a model as images (attachment_tools._VISION_IMAGE_TYPES). */
const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp'])

export function fileExtension(name) {
  const raw = String(name || '')
  const dot = raw.lastIndexOf('.')
  if (dot <= 0) return ''
  return raw.slice(dot).toLowerCase()
}

function positiveInteger(value) {
  return Number.isInteger(value) && value > 0 ? value : null
}

export function uploadLimitsFromApi(payload) {
  return {
    maxFiles: positiveInteger(payload?.max_files) ?? DEFAULT_MAX_ATTACHMENT_FILES,
    maxBytes: positiveInteger(payload?.max_bytes) ?? DEFAULT_MAX_ATTACHMENT_BYTES,
  }
}

export function formatAttachmentBytes(bytes, locale) {
  const n = Number(bytes)
  if (!Number.isFinite(n) || n < 0) return ''
  if (n < 1024) return `${locale ? n.toLocaleString(locale) : n} B`
  const units = ['KB', 'MB', 'GB']
  let idx = -1
  let v = n
  while (v >= 1024 && idx < units.length - 1) {
    v /= 1024
    idx += 1
  }
  const digits = v < 10 ? 1 : 0
  const amount = locale
    ? v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : digits ? v.toFixed(1) : Math.round(v)
  return `${amount} ${units[idx]}`
}

export function attachmentFileKey(file) {
  return `${file?.name || ''}:${file?.size || 0}:${file?.lastModified || 0}`
}

/** @returns {{ files: File[], rejected: { file: File, reason: string }[] }} */
export function mergeAttachmentFiles(existing, incoming, limits = {}) {
  const maxFiles = limits.maxFiles ?? DEFAULT_MAX_ATTACHMENT_FILES
  const maxBytes = limits.maxBytes ?? DEFAULT_MAX_ATTACHMENT_BYTES
  const merged = [...(existing || [])]
  const seen = new Set(merged.map(attachmentFileKey))
  const rejected = []

  for (const file of incoming || []) {
    if (!file) continue
    const key = attachmentFileKey(file)
    if (seen.has(key)) continue
    if (merged.length >= maxFiles) {
      rejected.push({ file, reason: 'max_files' })
      continue
    }
    if (file.size > maxBytes) {
      rejected.push({ file, reason: 'max_size' })
      continue
    }
    merged.push(file)
    seen.add(key)
  }
  return { files: merged, rejected }
}

export function isImageAttachment(file) {
  return isImageMime(file?.type)
}

export function isImageMime(mime) {
  return IMAGE_MIME_TYPES.has(String(mime || '').toLowerCase())
}

/** True when chat send is allowed: non-empty text and/or at least one file. */
export function canSendChatPayload(text, files) {
  return Boolean(String(text || '').trim() || (files && files.length > 0))
}

/**
 * Multipart body for POST /projects when the user attached files.
 * Field names must stay aligned with the create-project API.
 */
export function buildProjectCreateFormData(fields, files) {
  const formData = new FormData()
  const body = fields || {}
  formData.append('user_prompt', body.user_prompt ?? '')
  if (body.model_id) {
    formData.append('model_id', body.model_id)
    if (body.force_model) formData.append('force_model', 'true')
  } else if (body.run_config_id) {
    formData.append('run_config_id', body.run_config_id)
  }
  if (body.workflow_id) formData.append('workflow_id', body.workflow_id)
  if (body.approval_mode) formData.append('approval_mode', body.approval_mode)
  if (body.reasoning) formData.append('reasoning', JSON.stringify(body.reasoning))
  if (body.temperature != null) formData.append('temperature', String(body.temperature))
  for (const f of files || []) {
    if (f) formData.append('files', f, f.name)
  }
  return formData
}

/**
 * Multipart body for POST /projects/{id}/messages (text+files or files-only).
 * Empty content is intentional for files-only; backend supplies a stub title.
 */
export function buildMessageSendFormData(content, files) {
  const formData = new FormData()
  formData.append('content', content ?? '')
  for (const f of files || []) {
    if (f) formData.append('files', f, f.name)
  }
  return formData
}

export function chatMessageRequest(projectId, runId, content, files) {
  const query = runId ? `?${new URLSearchParams({ run_id: runId })}` : ''
  const init = files?.length
    ? { method: 'POST', body: buildMessageSendFormData(content, files) }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content }) }
  return { path: `/projects/${projectId}/messages${query}`, init }
}

/**
 * Map message.attachments[] to chip props for UserMessage (and similar).
 * @returns {{ key: string, label: string, sizeBytes: *, mime: string, downloadUrl: string }[]}
 */
export function userMessageAttachmentEntries(attachments) {
  if (!Array.isArray(attachments) || attachments.length === 0) return []
  return attachments.map((att) => {
    const label = att?.filename || att?.id || 'attachment'
    return {
      key: String(att?.id || label),
      label,
      sizeBytes: att?.size_bytes,
      mime: att?.content_type ? String(att.content_type) : '',
      downloadUrl: att?.download_url ? String(att.download_url) : '',
    }
  })
}


export const ATTACHMENT_SOURCE_AGENT = 'agent'
/** Keep in sync with USER_ATTACHMENTS_FOLDER / AGENT_ATTACHMENTS_FOLDER in file_attachments.py. */
export const USER_ATTACHMENTS_FOLDER = 'user_attachments'
export const AGENT_ATTACHMENTS_FOLDER = 'agent_attachments'

function attachmentFolder(item) {
  return item?.source === ATTACHMENT_SOURCE_AGENT ? AGENT_ATTACHMENTS_FOLDER : USER_ATTACHMENTS_FOLDER
}

export function attachmentDisplayName(item) {
  const pathTail = String(item?.path || '').split(/[/\\]/).pop()
  return item?.filename || pathTail || `${attachmentFolder(item)}/${item?.id}`
}

// An upload keeps the name the user typed; an agent-chosen name is backend
// text and is masked like an artifact path.
export function attachmentRowLabel(item) {
  const name = attachmentDisplayName(item)
  return item?.source === ATTACHMENT_SOURCE_AGENT ? maskBrand(name) : name
}

export function splitAttachmentsBySource(items) {
  const user = []
  const agent = []
  for (const item of items || []) {
    if (item?.source === ATTACHMENT_SOURCE_AGENT) agent.push(item)
    else user.push(item)
  }
  return { user, agent }
}
