import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch, readApiError } from '../utils_api'

export async function organizationRequest(path, options) {
  const response = await apiFetch(path, options)
  if (!response.ok) throw await readApiError(response)
  return response.status === 204 ? null : response.json()
}

export const organizationPath = id => `/tenants/${encodeURIComponent(id)}`
const write = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export function useOrganizations() {
  const [tenants, setTenants] = useState([])
  const [users, setUsers] = useState(null)
  const [metadata, setMetadata] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const controller = useRef(null)
  const load = useCallback(async () => {
    controller.current?.abort()
    const reader = new AbortController()
    controller.current = reader
    setLoading(true)
    setError(null)
    try {
      const rows = await organizationRequest('/tenants/', { signal: reader.signal })
      const [people, ...details] = await Promise.allSettled([
        organizationRequest('/auth/users', { signal: reader.signal }),
        ...rows.map(async tenant => {
          const [settings, connections] = await Promise.allSettled([
            organizationRequest(`${organizationPath(tenant.id)}/settings`, { signal: reader.signal }),
            organizationRequest(`${organizationPath(tenant.id)}/llm-connections`, { signal: reader.signal }),
          ])
          return [tenant.id, { settings: settings.status === 'fulfilled' ? settings.value : null, connections: connections.status === 'fulfilled' ? connections.value : null }]
        }),
      ])
      if (reader.signal.aborted) return
      setTenants(rows)
      setUsers(people.status === 'fulfilled' ? people.value : null)
      setMetadata(Object.fromEntries(details.filter(result => result.status === 'fulfilled').map(result => result.value)))
    } catch (failure) {
      if (!reader.signal.aborted) setError(failure)
    } finally {
      if (!reader.signal.aborted) setLoading(false)
    }
  }, [])
  useEffect(() => { load(); return () => controller.current?.abort() }, [load])

  const update = async (id, body) => {
    const updated = await organizationRequest(organizationPath(id), write('PUT', body))
    setTenants(current => current.map(tenant => tenant.id === id ? updated : tenant))
    return updated
  }
  const saveSettings = async (id, body) => {
    const updated = await organizationRequest(`${organizationPath(id)}/settings`, write('PUT', body))
    setMetadata(current => ({ ...current, [id]: { ...current[id], settings: updated } }))
    return updated
  }
  const create = async body => {
    const created = await organizationRequest('/tenants/', write('POST', body))
    setTenants(current => [...current, created])
    return created
  }
  const remove = async id => {
    await organizationRequest(organizationPath(id), { method: 'DELETE' })
    setTenants(current => current.filter(tenant => tenant.id !== id))
  }
  const updateUser = async (id, body) => {
    const updated = await organizationRequest(`/auth/users/${encodeURIComponent(id)}`, write('PUT', body))
    setUsers(current => current?.map(user => (user.id || user.user_id) === id ? updated : user) || [updated])
    return updated
  }
  const createUser = async body => {
    const created = await organizationRequest('/auth/users', write('POST', body))
    setUsers(current => [...(current || []), created])
    return created
  }
  const saveGateway = async (id, body, connection) => {
    const path = `${organizationPath(id)}/llm-connections${connection ? `/${encodeURIComponent(connection.slug)}` : ''}`
    const updated = await organizationRequest(path, write(connection ? 'PATCH' : 'POST', body))
    await catalogChanged(id)
    return updated
  }
  const catalogChanged = async id => {
    try {
      const connections = await organizationRequest(`${organizationPath(id)}/llm-connections`)
      setMetadata(current => ({ ...current, [id]: { ...current[id], connections } }))
    } catch {
      setMetadata(current => ({ ...current, [id]: { ...current[id], connections: null } }))
    }
  }
  return { tenants, users, metadata, loading, error, load, update, saveSettings, create, remove, catalogChanged, updateUser, createUser, saveGateway }
}
