import { useEffect, useRef, useState } from 'react'
import { organizationPath, organizationRequest } from './useOrganizations'
import { connectionSelection } from '../components/tenant/tenantLlmConnection'
import { administratorChanges, createOrganizationDraft, gatewayChanges, organizationSettings, validateOrganization } from '../components/tenant/organizationDraft'
import { saveOrganization } from '../components/tenant/saveOrganization'
import { useActionTranslation } from '../localization/useActionTranslation'
import { adminApiDetail } from '../localization/adminEntityCopy'

const json = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export function useOrganizationDraft(tenant, api, onSaved) {
  const t = useActionTranslation()
  const [form, setForm] = useState(() => createOrganizationDraft(tenant))
  const [loading, setLoading] = useState(!!tenant)
  const [loadError, setLoadError] = useState(null)
  const [failure, setFailure] = useState(null)
  const [pollError, setPollError] = useState(null)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [preview, setPreview] = useState(null)
  const [progress, setProgress] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [revision, setRevision] = useState(0)
  const [pollVersion, setPollVersion] = useState(0)
  const state = useRef({ tenant, settings: {}, connection: null, users: [], uncertain: false })
  const lock = useRef(false)
  const alive = useRef(true)
  const previewReader = useRef(null)
  const id = tenant?.id

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; previewReader.current?.abort() }
  }, [])
  useEffect(() => {
    if (!id) return undefined
    const reader = new AbortController()
    setLoading(true)
    setLoadError(null)
    Promise.all([
      organizationRequest(`${organizationPath(id)}/settings`, { signal: reader.signal }),
      organizationRequest(`${organizationPath(id)}/llm-connections`, { signal: reader.signal }),
      organizationRequest('/auth/users', { signal: reader.signal }),
    ]).then(([settings, connections, users]) => {
      if (reader.signal.aborted) return
      const selection = connectionSelection(connections)
      if (selection.issue) throw new Error(t('adminUi.organizationOneGatewayRequired'))
      state.current = { tenant, settings, connection: selection.connection, users, uncertain: false }
      setForm(createOrganizationDraft(tenant, settings, selection.connection, users))
      setFailure(null)
      setPollError(null)
      setPreview(null)
      setProgress(null)
      setErrors({})
    }).catch(error => { if (!reader.signal.aborted) setLoadError(adminApiDetail(t, error)) })
      .finally(() => { if (!reader.signal.aborted) setLoading(false) })
    return () => reader.abort()
    // The draft must survive acknowledged identity updates in the parent list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt])

  useEffect(() => {
    if (!id || form.connection?.catalog_status !== 'syncing' || saving) return undefined
    const reader = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const rows = await organizationRequest(`${organizationPath(id)}/llm-connections`, { signal: reader.signal })
        if (reader.signal.aborted) return
        const current = state.current.connection
        const next = rows.find(row => row.slug === current?.slug && row.enabled)
        if (!next || next.version !== current.version) {
          state.current.uncertain = true
          setFailure(t('adminUi.organizationGatewayChanged'))
          return
        }
        state.current.connection = next
        setPollError(null)
        setForm(value => ({ ...value, connection: next }))
        if (next.catalog_status !== 'syncing') setRevision(value => value + 1)
      } catch (error) { if (!reader.signal.aborted) setPollError(adminApiDetail(t, error)) }
      finally { if (!reader.signal.aborted) setPollVersion(value => value + 1) }
    }, 2000)
    return () => { clearTimeout(timer); reader.abort() }
  }, [id, form.connection?.catalog_status, saving, pollVersion, t])

  const update = (field, value) => {
    setForm(current => ({ ...current, [field]: value, ...(field === 'gateway' ? { default_model: '' } : {}) }))
    setErrors(current => ({ ...current, [field]: undefined }))
    if (field === 'gateway') {
      previewReader.current?.abort()
      setPreview(null)
      setPreviewing(false)
    }
  }
  const previewCatalog = async () => {
    const found = validateOrganization(form)
    const gatewayErrors = Object.fromEntries(Object.entries(found).filter(([key]) => ['api_key', 'base_url'].includes(key)))
    if (!form.connection && !form.gateway.api_key.trim()) gatewayErrors.api_key = 'adminUi.organizationEnterPreviewKey'
    setErrors(gatewayErrors)
    if (Object.keys(gatewayErrors).length || lock.current) return
    const reader = new AbortController()
    previewReader.current?.abort()
    previewReader.current = reader
    setPreviewing(true)
    setFailure(null)
    const connection = state.current.connection
    const body = { type: form.gateway.type, ...(form.gateway.base_url.trim() ? { base_url: form.gateway.base_url.trim() } : connection?.base_url ? { base_url: null } : {}),
      ...(form.gateway.api_key.trim() ? { api_key: form.gateway.api_key.trim() } : {}),
      ...(connection ? { tenant_id: state.current.tenant.id, slug: connection.slug, version: connection.version } : {}) }
    try {
      const result = await organizationRequest('/tenants/llm-catalog-preview', { ...json(body), signal: reader.signal })
      if (!reader.signal.aborted) setPreview(result.models)
    } catch (error) { if (!reader.signal.aborted) setFailure(adminApiDetail(t, error)) }
    finally { if (!reader.signal.aborted) setPreviewing(false) }
  }
  const submit = async () => {
    const found = validateOrganization(form, !state.current.tenant)
    try { administratorChanges(state.current.users, state.current.tenant?.id, form.administrators, form.demotions) }
    catch (error) { found.administrators = error.message }
    setErrors(found)
    if (Object.keys(found).length || lock.current) return
    lock.current = true
    previewReader.current?.abort()
    setPreviewing(false)
    setSaving(true)
    setFailure(null)
    try {
      const saved = await saveOrganization(form, state.current, api, value => alive.current && setProgress(value))
      if (alive.current) onSaved(saved.tenant)
    } catch (error) {
      if (alive.current) {
        setFailure([
          state.current.tenant && t('adminUi.organizationPartialSave', { name: state.current.tenant.name }),
          adminApiDetail(t, error),
          t(state.current.uncertain ? 'adminUi.organizationReloadBeforeContinuing' : 'adminUi.organizationRetrySave'),
        ].filter(Boolean).join(' '))
        setRevision(value => value + 1)
      }
    } finally { lock.current = false; if (alive.current) setSaving(false) }
  }
  const refreshCatalog = async () => {
    if (lock.current || gatewayChanges(form) || !state.current.connection) return
    lock.current = true
    setSaving(true)
    setFailure(null)
    try {
      const path = `${organizationPath(state.current.tenant.id)}/llm-connections/${encodeURIComponent(state.current.connection.slug)}/catalog/refresh`
      const result = await organizationRequest(path, { method: 'POST' })
      state.current.connection = result.connection
      setForm(current => ({ ...current, connection: result.connection }))
      setPollError(null)
      setRevision(value => value + 1)
      api.catalogChanged(state.current.tenant.id)
      setProgress(result.connection.catalog_status === 'error' ? 'adminUi.organizationRefreshFailed' : 'adminUi.organizationRefreshDone')
    } catch (error) {
      if (!alive.current) return
      setFailure(adminApiDetail(t, error))
      try {
        const rows = await organizationRequest(`${organizationPath(state.current.tenant.id)}/llm-connections`)
        if (!alive.current) return
        const original = state.current.connection
        const latest = connectionSelection(rows).connection
        if (!latest || latest.slug !== original.slug || latest.version !== original.version) {
          state.current.uncertain = true
          setFailure(t('adminUi.organizationGatewayChanged'))
        } else {
          state.current.connection = latest
          setForm(current => ({ ...current, connection: latest }))
          setPollError(null)
          setRevision(value => value + 1)
          api.catalogChanged(state.current.tenant.id)
        }
      } catch (readError) {
        if (alive.current) setPollError(adminApiDetail(t, readError))
      }
    }
    finally { lock.current = false; if (alive.current) setSaving(false) }
  }
  const changed = !state.current.tenant || form.name.trim() !== state.current.tenant.name || form.enabled !== state.current.tenant.enabled || !!gatewayChanges({ ...form, connection: state.current.connection }) || Object.keys(organizationSettings({ ...form, originalSettings: { default_model: '', max_concurrent_projects: 5, plugins: {}, ...state.current.settings } })).length > 0 || form.newAdmin || (() => { try { return administratorChanges(state.current.users, state.current.tenant?.id, form.administrators, form.demotions).length > 0 } catch { return true } })()
  return { form, update, loading, loadError, failure: failure || pollError, errors, saving, previewing, preview, previewCatalog, refreshCatalog, progress, submit, changed, state: state.current, revision,
    reload: () => { if (id) setAttempt(value => value + 1); else if (state.current.tenant) onSaved(state.current.tenant) },
  }
}
