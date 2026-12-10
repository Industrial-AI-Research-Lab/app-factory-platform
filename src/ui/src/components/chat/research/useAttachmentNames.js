import {createContext, useContext, useEffect, useMemo, useState} from 'react'
import {apiFetch} from '../../../utils_api.js'

const EMPTY = new Map()
const PAGE_SIZE = 500

async function projectAttachments(projectId) {
  const rows = []
  for (let skip = 0; ; skip += PAGE_SIZE) {
    const res = await apiFetch(`/projects/${projectId}/attachments?limit=${PAGE_SIZE}&skip=${skip}`)
    if (!res.ok) throw new Error(`Failed to list attachments (${res.status})`)
    const data = await res.json()
    const page = Array.isArray(data?.attachments) ? data.attachments : []
    rows.push(...page)
    if (!data?.truncated || page.length === 0) return rows
  }
}

export const AttachmentNames = createContext(EMPTY)

const namesOf = rows => new Map((Array.isArray(rows) ? rows : [])
  .filter(row => typeof row?.id === 'string' && typeof row?.filename === 'string')
  .map(row => [row.id, row.filename]))

export function messageAttachmentNames(messages) {
  return namesOf((Array.isArray(messages) ? messages : []).flatMap(message => message?.attachments || []))
}

// Names on the feed's own messages are live; the project list adds files attached
// in another run, and is re-read whenever a message brings a new attachment.
export function useProjectAttachmentNames(projectId, messages) {
  const fromMessages = useMemo(() => messageAttachmentNames(messages), [messages])
  const revision = useMemo(() => [...fromMessages.keys()].sort().join(), [fromMessages])
  const [fetched, setFetched] = useState(EMPTY)
  useEffect(() => {
    if (!projectId || !messages?.length) return undefined
    let active = true
    projectAttachments(projectId)
      .then(rows => { if (active) setFetched(namesOf(rows)) })
      .catch(error => console.warn(`[ATTACH] project=${projectId} — attachment names unavailable: ${error.message}`))
    return () => { active = false }
  }, [projectId, revision, messages?.length])
  return useMemo(() => new Map([...fetched, ...fromMessages]), [fetched, fromMessages])
}

export function useAttachmentNames() {
  return useContext(AttachmentNames)
}
