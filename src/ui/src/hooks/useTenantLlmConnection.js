import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch, createApiError } from '../utils_api'
import { connectionSelection } from '../components/tenant/tenantLlmConnection'
import { useActionTranslation } from '../localization/useActionTranslation'
import { adminApiDetail } from '../localization/adminEntityCopy'
import { API_ERROR_KEYS } from '../localization/apiError'

async function request(path, options) {
  const response = await apiFetch(path, options)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw createApiError(response.status, data)
  return data
}

export function useTenantLlmConnection(tenantId, onCatalogChange) {
  const t = useActionTranslation()
  const [selection, setSelection] = useState({ connection: null, issue: null })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [conflict, setConflict] = useState(false)
  const [notice, setNotice] = useState(null)
  const [pollVersion, setPollVersion] = useState(0)
  const alive = useRef(true)
  const lock = useRef(false)
  const controllers = useRef(new Set())
  const reader = useRef(null)
  const path = `/tenants/${encodeURIComponent(tenantId)}/llm-connections`

  useEffect(() => {
    alive.current = true
    const pending = controllers.current
    return () => {
      alive.current = false
      for (const controller of pending) controller.abort()
    }
  }, [])

  const load = useCallback(async (background = false) => {
    if (!tenantId) {
      setError(t('adminUi.hooks.yourAccountIsNotBoundToA'))
      setLoading(false)
      return false
    }
    const controller = new AbortController()
    reader.current?.abort()
    reader.current = controller
    controllers.current.add(controller)
    if (!background) { setLoading(true); setError(null) }
    try {
      const data = await request(path, { signal: controller.signal })
      if (!Array.isArray(data)) throw new Error('The gateway response is invalid. Reload to try again.')
      if (!alive.current || controller.signal.aborted) return false
      setError(null)
      setSelection(connectionSelection(data))
      setConflict(false)
      return true
    } catch (err) {
      if (alive.current && !controller.signal.aborted && err.name !== 'AbortError') setError(adminApiDetail(t, err))
      return false
    } finally {
      controllers.current.delete(controller)
      if (alive.current && !controller.signal.aborted && !background) setLoading(false)
    }
  }, [path, tenantId, t])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (selection.connection?.catalog_status !== 'syncing' || loading || busy || conflict) return undefined
    let active = true
    const timer = setTimeout(async () => {
      await load(true)
      if (active) setPollVersion(version => version + 1)
    }, 2000)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [selection, loading, busy, conflict, load, pollVersion])

  const mutate = async (payload, refresh = false, original = selection.connection) => {
    if (lock.current || !tenantId || selection.issue || conflict) return false
    lock.current = true
    reader.current?.abort()
    setBusy(true)
    setError(null)
    setNotice(null)
    const controller = new AbortController()
    controllers.current.add(controller)
    const current = original
    const target = current ? `${path}/${encodeURIComponent(current.slug)}` : path
    try {
      const data = await request(refresh ? `${target}/catalog/refresh` : target, {
        method: refresh || !current ? 'POST' : 'PATCH',
        ...(!refresh ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : {}),
        signal: controller.signal,
      })
      if (!alive.current) return false
      const updated = refresh ? data.connection : data
      if (!updated?.slug) throw new Error('The gateway response is incomplete. Reload before trying again.')
      setSelection({ connection: updated, issue: null })
      const syncFailed = updated.catalog_status === 'error' || data.sync?.status === 'error'
      setNotice(syncFailed ? (refresh ? t('adminUi.hooks.catalogSynchronizationFailedCheckTheErrorAnd') : t('adminUi.hooks.gatewaySavedCatalogSynchronizationFailedCheckThe'))
        : refresh ? (data.published === false ? t('adminUi.hooks.catalogWasNotPublishedReloadAndTry') : t('adminUi.hooks.catalogRefreshFinished'))
          : t('adminUi.hooks.gatewaySaved'))
      onCatalogChange?.()
      return true
    } catch (err) {
      if (!alive.current || err.name === 'AbortError') return false
      if (refresh || err.status === 409 || !err.status) await load(true)
      if (alive.current) {
        const message = adminApiDetail(t, err)
        setError(err.status === 409 && !Object.hasOwn(API_ERROR_KEYS, err.code)
          ? t('adminUi.hooks.reloadGatewaySettingsBeforeSavingAgain', { message })
          : message)
        setConflict(err.status === 409 || !err.status)
      }
      return false
    } finally {
      controllers.current.delete(controller)
      lock.current = false
      if (alive.current) setBusy(false)
    }
  }

  return { ...selection, loading, busy, error, conflict, notice, load, save: (payload, original) => mutate(payload, false, original), refresh: () => mutate(null, true) }
}
