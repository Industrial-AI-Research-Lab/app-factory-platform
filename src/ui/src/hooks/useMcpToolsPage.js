import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiFetch, createApiError, readApiError } from '../utils_api'
import { notify } from '../utils_notify'
import { emptyMcpToolForm, groupToolsByServer, hasWhitespace, isMcpTool, mcpCategoryLabel } from '../components/mcp/helpers'
import { entityDescriptionsForForm, entityDescriptionsForSave } from '../utils/entity_descriptions'
import { maskBrand } from '../utils/brand'
import useMcpCursorJson from './useMcpCursorJson'
import useMcpDiscoverImport from './useMcpDiscoverImport'
import useMcpHealthCheck from './useMcpHealthCheck'
import { formFromServerTools } from '../components/mcp/McpServerSettingsModal'
import { useAuth } from './useAuth'
import { useActionTranslation } from '../localization/useActionTranslation'
import { adminApiDetail, mcpDeleteServerPrompt, mcpDeleteToolPrompt, mcpForkPrompt } from '../localization/adminEntityCopy'

export default function useMcpToolsPage({ onImportSuccess } = {}) {
  const t = useActionTranslation()
  const { user } = useAuth()
  const isRoot = user?.role === 'root'
  const [tools, setTools] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState({})
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyMcpToolForm())
  const [modalError, setModalError] = useState(null)
  const [filter, setFilter] = useState('')
  const [editBaseMetadata, setEditBaseMetadata] = useState(null)
  const [showExternalMcpJson, setShowExternalMcpJson] = useState(true)
  const [serverSettingsGroup, setServerSettingsGroup] = useState(null)
  const [serverSettingsForm, setServerSettingsForm] = useState(null)
  const [serverSettingsError, setServerSettingsError] = useState(null)

  const health = useMcpHealthCheck({ autoCheckOnMount: true })

  const fetchAll = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await apiFetch('/configurations/mcp-tools/')
      if (!res.ok) {
        throw await readApiError(res)
      }
      const data = await res.json()
      const list = Array.isArray(data) ? data : []
      setTools(list.filter(isMcpTool))
    } catch (err) {
      setError(adminApiDetail(t, err))
      notify({ title: t('adminUi.hooks.failedToLoadMcpTools'), message: adminApiDetail(t, err), variant: 'error', ttl: 7000 })
    } finally {
      setLoading(false)
    }
  }, [t])

  const cursorJson = useMcpCursorJson({ onSaved: fetchAll })

  const discover = useMcpDiscoverImport({
    onToolsChanged: fetchAll,
    cursorJson,
    onImportSuccess,
  })

  const formIdHasSpaces = hasWhitespace(form.id)

  const filtered = useMemo(() => {
    return tools.filter(t => {
      if (!filter) return true
      const q = filter.toLowerCase()
      // t.name and t.mcp_server (serverId) both render through maskBrand in
      // McpToolsByServer — compare the masked value so typing the label on
      // screen still hits. id is a wire identifier, never displayed, stays raw.
      // mcp_server must ALSO match its raw form: the "Edit MCP" deep link
      // (EventModelCog -> ?server=<wire mcp_server>, resolveServer() in
      // eventEnrichment.js) pre-fills this same filter with the raw wire
      // value, not the masked label a human would type.
      return maskBrand(t.name || '').toLowerCase().includes(q) ||
             (t.id || t._id || '').toLowerCase().includes(q) ||
             maskBrand(t.mcp_server || '').toLowerCase().includes(q) ||
             (t.mcp_server || '').toLowerCase().includes(q)
    })
  }, [tools, filter])

  const groupedByServer = useMemo(() => groupToolsByServer(filtered), [filtered])

  // Shared servers are read-only for tenants (ADR-0013): the backend answers an
  // edit with 409 fork_required, and the confirmed fork copies the whole server.
  // Returns null when the user declines, otherwise the retry's result.
  const confirmForkThen = async (detail, retry, toolId) => {
    if (!window.confirm(mcpForkPrompt(t, detail, toolId))) return null
    const res = await apiFetch(
      `/configurations/mcp-tools/mcp-servers/${encodeURIComponent(detail.server_id)}/fork`,
      { method: 'POST' },
    )
    if (!res.ok) {
      throw await readApiError(res)
    }
    notify({
      title: t('adminUi.hooks.serverForked'),
      message: t('adminUi.hooks.createdYourCopyOfPlatformUpdatesNo', { server_id: detail.server_id }),
      variant: 'success',
      ttl: 6000,
    })
    return retry()
  }

  const isForkRequired = (detail) =>
    detail && typeof detail === 'object' && detail.code === 'fork_required'

  const toggleEnabled = async (tool) => {
    const id = tool.id || tool._id
    const putToggle = async () => {
      const res = await apiFetch(`/configurations/mcp-tools/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !tool.enabled }),
      })
      return res
    }
    setSaving(prev => ({ ...prev, [id]: true }))
    try {
      const res = await putToggle()
      if (!res.ok) {
        const e = await res.json().catch(() => ({}))
        if (isForkRequired(e.detail)) {
          await confirmForkThen(e.detail, async () => {
            const r2 = await putToggle()
            if (!r2.ok) {
              throw await readApiError(r2)
            }
            await fetchAll()
          }, id)
          return
        }
        throw createApiError(res.status, e)
      }
      const updated = await res.json()
      setTools(prev => prev.map(t => (t.id || t._id) === id ? updated : t))
    } catch (err) {
      notify({ title: t('adminUi.hooks.toggleFailed'), message: adminApiDetail(t, err), variant: 'error', ttl: 6000 })
    } finally {
      setSaving(prev => ({ ...prev, [id]: false }))
    }
  }

  const openEdit = (tool) => {
    const id = tool.id || tool._id
    const ext = (tool.metadata && tool.metadata.external_mcp) || {}
    setEditBaseMetadata(
      tool.metadata && typeof tool.metadata === 'object' ? { ...tool.metadata } : null
    )
    setEditingId(id)
    setForm({
      id,
      name: tool.name || id || '',
      rpc_name: tool.rpc_name || '',
      ...entityDescriptionsForForm(tool),
      category: mcpCategoryLabel(tool.category),
      source: 'mcp_server',
      mcp_server: tool.mcp_server || '',
      enabled: tool.enabled !== false,
      mcp_runtime_scope: ext.runtime_scope === 'tenant' ? 'tenant' : 'project',
      mcp_idle_timeout:
        ext.idle_timeout_seconds != null && ext.idle_timeout_seconds !== ''
          ? String(ext.idle_timeout_seconds)
          : '',
      mcp_on_project_complete: ext.on_project_complete === 'stop_only' ? 'stop_only' : 'remove',
    })
  }

  const closeModal = () => {
    setEditingId(null)
    setEditBaseMetadata(null)
    setModalError(null)
  }

  const saveTool = async () => {
    setModalError(null)
    if (formIdHasSpaces) {
      setModalError({ message: t('adminUi.toolIdCannotContainSpacesUseOr') })
      return
    }
    const wire = String(form.name || '').trim()
    if (wire) {
      if (wire.length > 64) {
        setModalError({ message: t('adminUi.hooks.wireNameMustBeAtMost64') })
        return
      }
      if (!/^[a-zA-Z0-9_-]+$/.test(wire)) {
        setModalError({ message: t('adminUi.hooks.wireNameMustMatchAZaZ0') })
        return
      }
    }
    const {
      mcp_runtime_scope: _rs,
      mcp_idle_timeout: _idle,
      mcp_on_project_complete: _opc,
      ...formRest
    } = form
    const body = { ...formRest, ...entityDescriptionsForSave(formRest), source: 'mcp_server' }
    if (!body.mcp_server) delete body.mcp_server
    if (!String(body.rpc_name || '').trim()) delete body.rpc_name
    const base = editBaseMetadata && typeof editBaseMetadata === 'object' ? { ...editBaseMetadata } : {}
    const em = { ...(base.external_mcp || {}) }
    em.runtime_scope = _rs || 'project'
    if (_idle !== '' && _idle != null) {
      const n = Number(_idle)
      if (!Number.isNaN(n)) em.idle_timeout_seconds = n
    } else {
      delete em.idle_timeout_seconds
    }
    em.on_project_complete = _opc || 'remove'
    body.metadata = { ...base, external_mcp: em }

    const id = editingId || form.id
    setSaving(prev => ({ ...prev, modal: true }))
    try {
      // eslint-disable-next-line no-unused-vars -- destructured only to exclude id from updateBody
      const { id: _id, ...updateBody } = body
      const res = await apiFetch(`/configurations/mcp-tools/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updateBody),
      })
      if (!res.ok) {
        const e = await res.json()
        const detail = e.detail
        if (detail && typeof detail === 'object' && detail.code === 'name_conflict') {
          setModalError(detail)
          return
        }
        if (isForkRequired(detail)) {
          const done = await confirmForkThen(detail, async () => {
            const r2 = await apiFetch(`/configurations/mcp-tools/${id}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(updateBody),
            })
            if (!r2.ok) {
              throw await readApiError(r2)
            }
            return true
          }, id)
          if (done) {
            closeModal()
            await fetchAll()
            notify({ title: t('adminUi.hooks.mcpToolUpdated'), message: body.name || id, variant: 'success', ttl: 4000 })
          }
          return
        }
        throw createApiError(res.status, e)
      }
      closeModal()
      await fetchAll()
      notify({ title: t('adminUi.hooks.mcpToolUpdated'), message: body.name || id, variant: 'success', ttl: 4000 })
    } catch (err) {
      setModalError(err)
      notify({ title: t('adminUi.hooks.saveFailed'), message: adminApiDetail(t, err), variant: 'error', ttl: 7000 })
    } finally {
      setSaving(prev => ({ ...prev, modal: false }))
    }
  }

  const deleteTool = async (tool) => {
    const id = tool.id || tool._id
    // Native confirm(), not React DOM — same maskBrand gap as confirmForkThen above.
    if (!confirm(mcpDeleteToolPrompt(t, tool, id))) return
    try {
      const res = await apiFetch(`/configurations/mcp-tools/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      if (!res.ok && res.status !== 204) {
        throw await readApiError(res)
      }
      setTools(prev => prev.filter(t => (t.id || t._id) !== id))
      notify({ title: t('adminUi.hooks.toolDeleted'), message: tool.name || id, variant: 'success', ttl: 4000 })
    } catch (err) {
      notify({ title: t('adminUi.hooks.deleteFailed'), message: adminApiDetail(t, err), variant: 'error', ttl: 7000 })
    }
  }

  const restartServer = async (group) => {
    const sid = String(group?.serverId || '').trim()
    const tenantId = String(group?.tenantId || '').trim()
    if (!sid || !tenantId || !group?.isZipHosted) return
    const saveKey = `server:${group.groupKey}`
    setSaving(prev => ({ ...prev, [saveKey]: true }))
    try {
      const res = await apiFetch(`/configurations/mcp-tools/mcp-servers/${encodeURIComponent(sid)}/restart`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenant_id: tenantId }),
      })
      if (!res.ok) {
        throw await readApiError(res)
      }
      const result = await res.json()
      await fetchAll()
      notify({
        title: t('adminUi.hooks.serverRestarted'),
        message: t('adminUi.hooks.isReadyToolSDiscovered', { sid, value2: result.tools_count || 0 }),
        variant: 'success',
        ttl: 5000,
      })
    } catch (err) {
      notify({ title: t('adminUi.hooks.restartServerFailed'), message: adminApiDetail(t, err), variant: 'error', ttl: 8000 })
      await fetchAll()
    } finally {
      setSaving(prev => ({ ...prev, [saveKey]: false }))
    }
  }

  const deleteMcpServer = async (group) => {
    const sid = String(group?.serverId || '').trim()
    const tenantId = String(group?.tenantId || '').trim()
    if (!sid || sid === '(no server)' || !tenantId || !group?.tools?.length) return
    // Native confirm(), not React DOM — same maskBrand gap as confirmForkThen above.
    if (!window.confirm(mcpDeleteServerPrompt(t, group, sid, tenantId))) return
    const saveKey = `server:${group.groupKey}`
    setSaving(prev => ({ ...prev, [saveKey]: true }))
    try {
      const res = await apiFetch(`/configurations/mcp-tools/mcp-servers/${encodeURIComponent(sid)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenant_id: tenantId }),
      })
      if (!res.ok) {
        throw await readApiError(res)
      }
      await fetchAll()
      await cursorJson.load()
      notify({ title: t('adminUi.hooks.serverRemoved'), message: t('adminUi.hooks.deleted', { sid }), variant: 'success', ttl: 5000 })
    } catch (err) {
      notify({ title: t('adminUi.hooks.deleteServerFailed'), message: adminApiDetail(t, err), variant: 'error', ttl: 8000 })
      await fetchAll()
    } finally {
      setSaving(prev => ({ ...prev, [saveKey]: false }))
    }
  }

  const openServerSettings = (group) => {
    const sid = String(group?.serverId || '').trim()
    if (!sid || sid === '(no server)') return
    setServerSettingsError(null)
    setServerSettingsGroup(group)
    setServerSettingsForm(formFromServerTools(group.tools))
  }

  const closeServerSettings = () => {
    setServerSettingsGroup(null)
    setServerSettingsForm(null)
    setServerSettingsError(null)
  }

  const saveServerConnection = async (body) => {
    const group = serverSettingsGroup
    const sid = String(group?.serverId || '').trim()
    if (!sid || !body) return
    const saveKey = `server:${group.groupKey}`
    setServerSettingsError(null)
    setSaving(prev => ({ ...prev, [saveKey]: true }))
    // Shared-group UI may pass tenant_id=__system__. Strip only for non-root so
    // tenant_admin gets fork_required; root keeps __system__ for in-place platform edit.
    const payload = { ...body }
    if (!isRoot && payload.tenant_id === '__system__') delete payload.tenant_id
    try {
      const putOnce = async () => {
        const res = await apiFetch(
          `/configurations/mcp-tools/mcp-servers/${encodeURIComponent(sid)}/connection`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          },
        )
        return res
      }
      let res = await putOnce()
      if (!res.ok) {
        const e = await res.json().catch(() => ({}))
        if (isForkRequired(e.detail)) {
          // Shared-group form is system-seeded — never apply it onto the fork
          // after catch-up (would wipe tenant credentials). Fork, then stop;
          // user opens Settings on the owned group.
          const fromShared = group.tenantId === '__system__' && !isRoot
          const retryRes = await confirmForkThen(
            e.detail,
            fromShared
              ? async () => ({ ok: true, _forkOnly: true })
              : putOnce,
          )
          if (!retryRes) return
          if (retryRes._forkOnly) {
            await fetchAll()
            await cursorJson.load()
            closeServerSettings()
            notify({
              title: t('adminUi.hooks.serverForked'),
              message: t('adminUi.hooks.openSettingsOnYourCopyOfTo', { sid }),
              variant: 'success',
              ttl: 7000,
            })
            return
          }
          res = retryRes
        } else {
          throw createApiError(res.status, e)
        }
      }
      if (!res.ok) {
        throw await readApiError(res)
      }
      const result = await res.json()
      await fetchAll()
      await cursorJson.load()
      closeServerSettings()
      notify({
        title: t('adminUi.hooks.serverSettingsSaved'),
        message: t('adminUi.hooks.updatedToolSOn', { value1: result.tools_updated || 0, sid }),
        variant: 'success',
        ttl: 5000,
      })
    } catch (err) {
      setServerSettingsError(adminApiDetail(t, err))
      notify({ title: t('adminUi.hooks.saveSettingsFailed'), message: adminApiDetail(t, err), variant: 'error', ttl: 8000 })
    } finally {
      setSaving(prev => ({ ...prev, [saveKey]: false }))
    }
  }

  useEffect(() => { fetchAll() }, [fetchAll])

  return {
    tools,
    loading,
    error,
    saving,
    editingId,
    form,
    setForm,
    modalError,
    filter,
    setFilter,
    groupedByServer,
    filtered,
    showExternalMcpJson,
    setShowExternalMcpJson,
    discoverServerIdHasSpaces: discover.discoverServerIdHasSpaces,
    formIdHasSpaces,
    fetchAll,
    toggleEnabled,
    openEdit,
    closeModal,
    saveTool,
    deleteTool,
    restartServer,
    deleteServer: deleteMcpServer,
    openServerSettings,
    closeServerSettings,
    saveServerConnection,
    serverSettingsGroup,
    serverSettingsForm,
    setServerSettingsForm,
    serverSettingsError,
    clearModalError: () => setModalError(null),
    isRoot,
    health,
    cursorJson,
    discover,
  }
}
