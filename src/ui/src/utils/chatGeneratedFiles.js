/**
 * Files saved with no message between them share one card.
 */

import { timestampMs } from '../utils_time.js'

export function insertGeneratedFileCards(messages, files) {
  const msgs = Array.isArray(messages) ? [...messages] : []
  const fls = (Array.isArray(files) ? files : [])
    .filter((f) => f && (f.checkpoint_sequence || 0) > 0)
    .sort((a, b) => a.checkpoint_sequence - b.checkpoint_sequence)

  if (fls.length === 0) return msgs

  const sortedMsgs = [...msgs].sort((a, b) => (a.sequence || 0) - (b.sequence || 0))
  const out = []
  let fi = 0

  for (const msg of sortedMsgs) {
    const seq = msg.sequence || 0
    const group = []
    while (fi < fls.length && fls[fi].checkpoint_sequence < seq) {
      group.push(fls[fi])
      fi += 1
    }
    if (group.length) {
      out.push(makeGeneratedFilesCard(group))
    }
    out.push(msg)
  }

  if (fi < fls.length) {
    out.push(makeGeneratedFilesCard(fls.slice(fi)))
  }
  return out
}

export function mergeMessagesAndThoughts(messages, thoughts) {
  if (!thoughts?.length) return messages

  const getTime = (item) => {
    if (item?.created_at) return timestampMs(item.created_at)
    if (item?.timestamp) {
      return item.timestamp instanceof Date
        ? item.timestamp.getTime()
        : timestampMs(item.timestamp)
    }
    return 0
  }

  const combined = [...messages, ...thoughts]
  combined.sort((a, b) => {
    const timeDiff = getTime(a) - getTime(b)
    if (Math.abs(timeDiff) > 1000) return timeDiff
    const seqA = a.sequence ?? (a._eventIdx !== undefined ? 100000 + a._eventIdx : 0)
    const seqB = b.sequence ?? (b._eventIdx !== undefined ? 100000 + b._eventIdx : 0)
    return seqA - seqB
  })

  return combined
}

function makeGeneratedFilesCard(group) {
  const first = group[0]
  // Prefer updated_at: the time-ordered merge must place an edited file at its
  // last edit, not its first create.
  const created_at = first.updated_at || first.created_at || null
  return {
    type: 'generated_files',
    id: `generated-files-${first.checkpoint_sequence}`,
    sequence: first.checkpoint_sequence,
    created_at,
    files: group,
  }
}
