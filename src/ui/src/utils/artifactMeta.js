import { formatAttachmentBytes } from './attachmentFiles.js'
import { formatProjectTime } from './projectLaunch.js'
import { maskBrand } from './brand.js'

export function savedLabel(artifact, options) {
  // Legacy context artifacts have no updated_at; a few carry timestamp instead.
  const time = formatProjectTime(
    artifact?.updated_at ?? artifact?.timestamp ?? artifact?.created_at,
    options
  )
  // formatAttachmentBytes(null) is '0 B' (Number(null) is 0), so a genuinely
  // unknown size must be filtered out here, not left to that function.
  const sizeBytes = artifact?.size_bytes
  const size = sizeBytes === null || sizeBytes === undefined ? '' : formatAttachmentBytes(sizeBytes, options?.locale)
  if (!time && !size) return null
  const value = time && size ? `${time} · ${size}` : time || size
  if (options?.t) return options.t('projectsUi.artifact.saved', { value })
  if (!time) return `Saved ${size}`
  return size ? `Saved ${time} · ${size}` : `Saved ${time}`
}

export function creatorLabel(artifact, t) {
  const createdBy = (name) => t ? t('projectsUi.artifact.createdBy', { name }) : `Created by ${name}`
  const creator = artifact?.creator
  if (creator && typeof creator === 'object') {
    if (creator.kind === 'agent') {
      const agentId = String(creator.agent_id || '').trim()
      if (agentId) {
        const tool = String(creator.tool || '').trim()
        const text = tool ? `${agentId} · ${tool}` : agentId
        return createdBy(maskBrand(text))
      }
    } else if (creator.kind === 'a2a') {
      const agent = String(creator.agent || '').trim()
      if (agent) return createdBy(maskBrand(agent))
    }
  }
  return createdBy('—')
}

export function archiveCreatedLabel(ref, options) {
  const time = formatProjectTime(ref?.created_at, options)
  return time ? options?.t?.('projectsUi.artifact.created', { time }) ?? `Created ${time}` : null
}
