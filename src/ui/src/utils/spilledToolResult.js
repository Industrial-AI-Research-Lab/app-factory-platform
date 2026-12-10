/**
 * archive_inspect results also carry ref_id; only kind "archive_ref" marks
 * this result itself as spilled.
 */

export function spilledResultRefId(result) {
  const data = result?.data
  if (!data || typeof data !== 'object') return null

  const stamped = data.archive_ref_id
  if (typeof stamped === 'string' && stamped) return stamped

  let payload = data.result
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload)
    } catch {
      return null
    }
  }
  if (!payload || typeof payload !== 'object') return null
  if (payload.kind === 'sandbox_file') {
    const copy = payload.archive_ref_id
    return typeof copy === 'string' && copy ? copy : null
  }
  if (payload.kind !== 'archive_ref') return null
  const refId = payload.ref_id
  return typeof refId === 'string' && refId ? refId : null
}
