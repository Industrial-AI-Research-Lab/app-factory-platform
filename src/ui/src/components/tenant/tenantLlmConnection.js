export function connectionSelection(connections) {
  const enabled = connections.filter(connection => connection.enabled)
  if (enabled.length === 1) return { connection: enabled[0], issue: null }
  if (enabled.length > 1) return { connection: null, issue: 'Several gateways are enabled. Ask an administrator to leave one enabled connection through the API.' }
  if (connections.length) return { connection: null, issue: 'All gateways are disabled. Ask an administrator to enable one connection through the API.' }
  return { connection: null, issue: null }
}

export function connectionPayload(draft, connection) {
  const type = draft.type
  const baseUrl = draft.base_url.trim() || null
  const key = draft.api_key.trim()
  if (!connection) return { slug: 'default', type, base_url: baseUrl, api_key: key }
  const payload = {}
  if (type !== connection.type) payload.type = type
  if (baseUrl !== (connection.base_url || null)) payload.base_url = baseUrl
  if (key) payload.api_key = key
  return Object.keys(payload).length ? { version: connection.version, ...payload } : null
}
