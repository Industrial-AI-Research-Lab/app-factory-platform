export function requestLimitFormValue(runtime) {
  const value = runtime?.max_request_bytes
  return value == null || value === '' ? '' : String(value)
}

// Three outcomes for the save body: a whole number of bytes, null to clear a
// stored limit, or undefined so a server that never had one is not touched.
export function requestLimitForSave(raw, hadLimit) {
  const text = String(raw ?? '').trim()
  if (!text) return { value: hadLimit ? null : undefined }
  const limit = Number(text)
  return Number.isInteger(limit) && limit >= 1 ? { value: limit } : { error: 'invalid' }
}
