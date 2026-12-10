import {apiFetch} from '../../../utils_api.js'
import {triggerBlobDownload} from '../../../utils/exportBytes.js'

export function attachmentRawPath(projectId, attachmentId) {
  return `/projects/${encodeURIComponent(projectId)}/attachments/${encodeURIComponent(attachmentId)}?raw=1`
}

export async function downloadAttachment({projectId, reference, request = apiFetch, save = triggerBlobDownload}) {
  const response = await request(attachmentRawPath(projectId, reference.attachment_id))
  if (!response.ok) throw new Error(`Файл недоступен (HTTP ${response.status})`)
  save(await response.blob(), reference.filename || reference.attachment_id)
}
