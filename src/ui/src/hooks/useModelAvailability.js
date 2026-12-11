import { useEffect, useState } from 'react'
import { apiFetch } from '../utils_api'

export function useModelAvailability(modelId, tenantId, enabled = true) {
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    setUnavailable(false)
    if (!enabled || !modelId) return
    const controller = new AbortController()
    const query = tenantId ? `?tenant_id=${encodeURIComponent(tenantId)}` : ''
    apiFetch(`/settings/models/${encodeURIComponent(modelId)}${query}`, { signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setUnavailable(response.status === 404) })
      .catch(() => {})
    return () => controller.abort()
  }, [modelId, tenantId, enabled])
  return unavailable
}
