import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { emptyDiscoverForm, hasWhitespace, mcpLaunchFields } from '../components/mcp/helpers'
import { apiFetch, readApiError } from '../utils_api'
import { notify } from '../utils_notify'
import { useActionTranslation } from '../localization/useActionTranslation'
import { adminApiDetail } from '../localization/adminEntityCopy'

export function mcpDiscoveryPayload(form, connectMode) {
  const headers = form.headers.filter(h => h.name.trim())
  const isRemote = connectMode === 'remote'
  return {
    server_id: form.server_id.trim(),
    endpoint: isRemote ? form.endpoint.trim() : '',
    mode: isRemote && form.mode === 'stdio' ? 'http' : form.mode,
    timeout_seconds: Number(form.timeout_seconds) || 30,
    headers: headers.length ? headers : null,
    ...mcpLaunchFields(form, connectMode),
    container_port: connectMode === 'docker' ? Number(form.container_port) || 8080 : null,
    endpoint_path: connectMode === 'docker' ? (form.path || '/mcp').trim() || '/mcp' : null,
  }
}

export function discoverFormFromZipPayload(zipPayload, imageTag) {
  const serverId = String(zipPayload?.server_id || '').trim()
  if (!serverId || hasWhitespace(serverId)) return null

  return {
    ...emptyDiscoverForm(),
    server_id: serverId,
    mode: zipPayload?.mode || 'streamable-http',
    image: String(imageTag || zipPayload?.image || '').trim(),
    container_port: Number(zipPayload?.container_port) || 8080,
    path: zipPayload?.path || '/mcp',
    timeout_seconds: 120,
    mcp_runtime_scope: zipPayload?.runtime_scope || 'tenant',
    mcp_source: 'zip',
  }
}

function requestKey(connectMode, payload) {
  return JSON.stringify([connectMode, payload])
}

async function fetchDiscoveredTools(payload) {
  const res = await apiFetch('/configurations/mcp-tools/mcp-servers/discover', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    throw await readApiError(res)
  }
  const data = await res.json()
  return data.tools || []
}

export default function useMcpDiscovery(payload, connectMode, validServerId) {
  const t = useActionTranslation()
  const [discovery, setDiscovery] = useState(null)
  const [selectedDiscovered, setSelectedDiscovered] = useState({})
  const [lastCheckedIdx, setLastCheckedIdx] = useState(null)
  const activeRequest = useRef(null)
  const key = validServerId ? requestKey(connectMode, payload) : null
  const currentDiscovery = discovery?.request.key === key ? discovery : null
  const discovering = currentDiscovery?.tools === null
  const discoveredTools = currentDiscovery?.tools ?? []

  const resetDiscovery = useCallback(() => {
    activeRequest.current = null
    setDiscovery(null)
    setSelectedDiscovered({})
    setLastCheckedIdx(null)
  }, [])

  useLayoutEffect(() => {
    if (activeRequest.current && activeRequest.current.request.key !== key) resetDiscovery()
  }, [key, resetDiscovery])

  useEffect(() => () => { activeRequest.current = null }, [])

  const discoverTools = async (payload, connectMode, successMessage, source = 'manual') => {
    resetDiscovery()
    if (connectMode === 'remote' && !payload.endpoint) {
      notify({ title: t('adminUi.hooks.discoveryFailed'), message: t('adminUi.hooks.remoteMcpUrlRequired'), variant: 'error', ttl: 8000 })
      return
    }
    const request = { key: requestKey(connectMode, payload), payload }
    activeRequest.current = { request, pendingSource: source }
    setDiscovery({ request, tools: null })
    try {
      const tools = await fetchDiscoveredTools(payload)
      if (activeRequest.current?.request !== request) return
      activeRequest.current.pendingSource = null
      setSelectedDiscovered(Object.fromEntries(tools.map(tool => [tool.name, true])))
      setDiscovery({ request, tools })
      notify({ ...successMessage(tools.length), variant: 'success', ttl: 5000 })
    } catch (err) {
      if (activeRequest.current?.request !== request) return
      resetDiscovery()
      notify({ title: t('adminUi.hooks.discoveryFailed'), message: adminApiDetail(t, err), variant: 'error', ttl: 8000 })
    }
  }

  const cancelPendingZipDiscovery = () => {
    const active = activeRequest.current
    if (active?.pendingSource === 'zip' && active.request === currentDiscovery?.request) {
      resetDiscovery()
    }
  }

  const matchesDiscovery = (otherPayload, otherConnectMode) =>
    currentDiscovery?.request.key === requestKey(otherConnectMode, otherPayload)

  const selectedDiscovery = () => {
    if (!currentDiscovery?.tools || currentDiscovery.request !== activeRequest.current?.request) return null
    return {
      payload: currentDiscovery.request.payload,
      tools: discoveredTools.filter(tool => selectedDiscovered[tool.name]),
    }
  }

  const toggleAllDiscovered = () => {
    const allSelected = discoveredTools.every(tool => selectedDiscovered[tool.name])
    setSelectedDiscovered(Object.fromEntries(discoveredTools.map(tool => [tool.name, !allSelected])))
  }

  const onDiscoveredCheckChange = (idx, checked, withShift) => {
    const current = discoveredTools[idx]
    if (!current) return
    setSelectedDiscovered(prev => {
      const next = { ...prev, [current.name]: checked }
      if (withShift && lastCheckedIdx !== null && lastCheckedIdx >= 0 && lastCheckedIdx < discoveredTools.length) {
        const start = Math.min(lastCheckedIdx, idx)
        const end = Math.max(lastCheckedIdx, idx)
        for (let i = start; i <= end; i += 1) {
          const tool = discoveredTools[i]
          if (tool) next[tool.name] = checked
        }
      }
      return next
    })
    setLastCheckedIdx(idx)
  }

  return {
    discoverTools,
    resetDiscovery,
    cancelPendingZipDiscovery,
    matchesDiscovery,
    selectedDiscovery,
    discovering,
    discoveredTools,
    selectedDiscovered,
    toggleAllDiscovered,
    onDiscoveredCheckChange,
  }
}
