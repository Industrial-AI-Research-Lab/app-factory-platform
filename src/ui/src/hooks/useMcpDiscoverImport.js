import { useEffect, useState } from 'react'
import { apiFetch, readApiError } from '../utils_api'
import {
  cursorEntryToDiscoverForm,
  parseCursorMcpServersJson,
} from '../utils/mcp_cursor_preset'
import { batchToolFromDiscovered } from '../utils/mcpDiscoverBatch'
import { notify } from '../utils_notify'
import {
  emptyDiscoverForm,
  hasWhitespace,
  upsertServerIntoCursorJsonText,
} from '../components/mcp/helpers'
import useMcpDiscovery, { discoverFormFromZipPayload, mcpDiscoveryPayload } from './useMcpDiscovery'
import { useActionTranslation } from '../localization/useActionTranslation'
import { adminApiDetail } from '../localization/adminEntityCopy'

export default function useMcpDiscoverImport({
  onToolsChanged,
  cursorJson,
  onImportSuccess,
}) {
  const t = useActionTranslation()
  const {
    raw: mcpPresetRaw,
    baselineRaw,
    setError: setMcpPresetError,
    saveTenantCursorJson,
  } = cursorJson

  const [discoverForm, setDiscoverForm] = useState(emptyDiscoverForm)
  const [showDiscovery, setShowDiscovery] = useState(true)
  const [mcpParseRaw, setMcpParseRaw] = useState('')
  const [mcpPresetEntries, setMcpPresetEntries] = useState(null)
  const [mcpPresetSelectedKey, setMcpPresetSelectedKey] = useState('')
  const [mcpPresetWarnings, setMcpPresetWarnings] = useState([])
  const [mcpPresetNpxDockerImage, setMcpPresetNpxDockerImage] = useState('')
  const [discoveryConnectMode, setDiscoveryConnectMode] = useState('remote')
  const [importSaving, setImportSaving] = useState(false)

  const discoverServerIdHasSpaces = hasWhitespace(discoverForm.server_id)
  const payload = mcpDiscoveryPayload(discoverForm, discoveryConnectMode)
  const {
    discoverTools,
    resetDiscovery,
    matchesDiscovery,
    selectedDiscovery,
    ...discoveryState
  } = useMcpDiscovery(payload, discoveryConnectMode, Boolean(payload.server_id && !discoverServerIdHasSpaces))

  const mcpPresetDockerOptions = () => ({
    runNpxInDocker: true,
    npxRunnerImage: mcpPresetNpxDockerImage.trim() || undefined,
  })

  const applyCursorPresetForKey = (key, entry) => {
    setMcpPresetError(null)
    try {
      const { form: df, warnings } = cursorEntryToDiscoverForm(key, entry, mcpPresetDockerOptions())
      setDiscoverForm(df)
      setDiscoveryConnectMode(df.mode === 'stdio' ? 'docker' : 'remote')
      setMcpPresetWarnings(warnings)
      resetDiscovery()
    } catch (e) {
      setMcpPresetError(e.message || String(e))
      setMcpPresetWarnings([])
    }
  }

  useEffect(() => {
    if (!mcpPresetEntries?.length || !mcpPresetSelectedKey) return
    const found = mcpPresetEntries.find(([k]) => k === mcpPresetSelectedKey)
    if (!found) return
    try {
      const { form: df, warnings } = cursorEntryToDiscoverForm(found[0], found[1], {
        runNpxInDocker: true,
        npxRunnerImage: mcpPresetNpxDockerImage.trim() || undefined,
      })
      setDiscoverForm(df)
      setMcpPresetWarnings(warnings)
      setMcpPresetError(null)
    } catch (e) {
      setMcpPresetError(e.message || String(e))
    }
  }, [mcpPresetNpxDockerImage, mcpPresetEntries, mcpPresetSelectedKey, setMcpPresetError])

  useEffect(() => {
    setDiscoverForm((f) => {
      if (discoveryConnectMode === 'docker') return f
      if (discoveryConnectMode === 'remote') {
        return f.mode === 'stdio' ? { ...f, mode: 'http' } : f
      }
      return f
    })
  }, [discoveryConnectMode])

  const parseCursorPresetJson = () => {
    setMcpPresetError(null)
    setMcpPresetWarnings([])
    try {
      const { entries } = parseCursorMcpServersJson(mcpParseRaw.trim() || '{}')
      setMcpPresetEntries(entries)
      const firstKey = entries[0][0]
      setMcpPresetSelectedKey(firstKey)
      applyCursorPresetForKey(firstKey, entries[0][1])
      notify({ title: t('adminUi.hooks.jsonParsed'), message: t('adminUi.hooks.serverSLoadedIntoForm', { length: entries.length }), variant: 'success', ttl: 4000 })
    } catch (e) {
      setMcpPresetEntries(null)
      setMcpPresetSelectedKey('')
      const msg = e.message || String(e)
      setMcpPresetError(msg)
      notify({ title: t('adminUi.hooks.parseFailed'), message: msg, variant: 'error', ttl: 7000 })
    }
  }

  const onMcpPresetServerChange = (key) => {
    setMcpPresetSelectedKey(key)
    if (!mcpPresetEntries) return
    const found = mcpPresetEntries.find(([k]) => k === key)
    if (found) applyCursorPresetForKey(found[0], found[1])
  }

  const discoverExternalTools = async () => {
    if (!payload.server_id) {
      notify({ title: t('adminUi.hooks.serverIdRequired'), message: t('adminUi.hooks.enterAServerIdentifierBeforeDiscover'), variant: 'warning', ttl: 5000 })
      return
    }
    if (discoverServerIdHasSpaces) {
      notify({ title: t('adminUi.hooks.invalidServerId'), message: t('adminUi.hooks.serverIdCannotContainSpaces'), variant: 'warning', ttl: 5000 })
      return
    }

    return discoverTools(payload, discoveryConnectMode, count => ({
      title: t('adminUi.hooks.discoveryComplete'),
      message: t('adminUi.hooks.foundToolSOnServer', { length: count, value2: payload.server_id }),
    }))
  }

  const resetZipDiscoverSession = () => {
    setDiscoverForm(emptyDiscoverForm())
    setDiscoveryConnectMode('remote')
    resetDiscovery()
  }

  const applyZipPackageToDiscoverForm = (zipPayload, imageTag) => {
    const formSnapshot = discoverFormFromZipPayload(zipPayload, imageTag)
    if (!formSnapshot) {
      resetZipDiscoverSession()
      return null
    }
    setDiscoverForm(formSnapshot)
    setDiscoveryConnectMode('docker')
    resetDiscovery()
    return formSnapshot
  }

  const matchesZipDiscovery = (zipPayload, imageTag) => {
    if (discoverForm.mcp_source !== 'zip') return false
    const formSnapshot = discoverFormFromZipPayload(zipPayload, imageTag)
    return Boolean(formSnapshot && matchesDiscovery(mcpDiscoveryPayload(formSnapshot, 'docker'), 'docker'))
  }

  const discoverAfterZipImport = async (zipPayload, imageTag) => {
    const serverId = String(zipPayload?.server_id || '').trim()
    if (!serverId) {
      notify({ title: t('adminUi.hooks.serverIdRequired'), variant: 'warning', ttl: 4000 })
      return
    }
    if (hasWhitespace(serverId)) {
      notify({ title: t('adminUi.hooks.invalidServerId'), message: t('adminUi.hooks.serverIdCannotContainSpaces'), variant: 'warning', ttl: 5000 })
      return
    }
    const formSnapshot = applyZipPackageToDiscoverForm(zipPayload, imageTag)
    if (!formSnapshot) return

    return discoverTools(mcpDiscoveryPayload(formSnapshot, 'docker'), 'docker', count => ({
      title: t('adminUi.hooks.toolsDiscovered'),
      message: t('adminUi.hooks.toolSFromBuiltImageSelectAnd', { length: count }),
    }), 'zip')
  }

  const importDiscoveredTools = async () => {
    const selection = selectedDiscovery()
    if (!selection?.tools.length) {
      notify({ title: t('adminUi.hooks.nothingSelected'), message: t('adminUi.hooks.selectAtLeastOneDiscoveredToolTo'), variant: 'warning', ttl: 5000 })
      return
    }
    if ((mcpPresetRaw || '') !== (baselineRaw || '')) {
      const proceed = window.confirm(
        t('adminUi.hooks.mcpJsonEditorHasUnsavedChangesImport')
      )
      if (!proceed) return
    }
    setImportSaving(true)
    try {
      const { server_id: serverId, endpoint_path: endpointPath, ...runtime } = selection.payload
      const chosen = selection.tools
      const metadata = {
        external_mcp: {
          ...runtime,
          container_port: runtime.container_port ?? 8080,
          path: endpointPath ?? '/mcp',
          headers: runtime.headers ?? [],
          ...(discoveryConnectMode === 'docker' && discoverForm.mcp_source === 'zip'
            ? { source: 'zip', recover_on_startup: true }
            : {}),
          ...(discoveryConnectMode === 'docker'
            ? {
                runtime_scope: discoverForm.mcp_runtime_scope || 'project',
                on_project_complete: discoverForm.mcp_on_project_complete || 'remove',
                ...(discoverForm.mcp_idle_timeout !== '' && discoverForm.mcp_idle_timeout != null
                  ? (() => {
                      const n = Number(discoverForm.mcp_idle_timeout)
                      return Number.isNaN(n) ? {} : { idle_timeout_seconds: n }
                    })()
                  : {}),
              }
            : {}),
        },
      }
      const tools = chosen.map((t) => batchToolFromDiscovered(serverId, t))
      const res = await apiFetch('/configurations/mcp-tools/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mcp_server: serverId,
          metadata,
          tools,
        }),
      })
      if (!res.ok) {
        throw await readApiError(res)
      }
      const created = await res.json()
      const importedCount = created.created_count ?? chosen.length
      await onToolsChanged()

      // Tools are already committed by batch; cursor.json is best-effort UX sync
      // (backend also syncs from tools). Do not treat cursor failure as import failure.
      let cursorError = null
      try {
        const mergedCursorJson = upsertServerIntoCursorJsonText(
          baselineRaw || mcpPresetRaw,
          { ...discoverForm, endpoint: runtime.endpoint, mode: runtime.mode },
        )
        await saveTenantCursorJson(mergedCursorJson)
      } catch (err) {
        cursorError = err?.message || String(err)
      }

      if (cursorError) {
        notify({
          title: t('adminUi.hooks.toolsImported'),
          message: t('adminUi.hooks.importedToolSForButMcpJson', { importedCount, serverId, cursorError }),
          variant: 'warning',
          ttl: 9000,
        })
      } else {
        notify({
          title: t('adminUi.hooks.importComplete'),
          message: t('adminUi.hooks.importedToolSForServer', { importedCount, serverId }),
          variant: 'success',
          ttl: 6000,
        })
      }
      onImportSuccess?.()
    } catch (err) {
      notify({ title: t('adminUi.hooks.importFailed'), message: adminApiDetail(t, err), variant: 'error', ttl: 8000 })
    } finally {
      setImportSaving(false)
    }
  }

  return {
    ...discoveryState,
    discoverForm,
    setDiscoverForm,
    showDiscovery,
    setShowDiscovery,
    mcpParseRaw,
    setMcpParseRaw,
    mcpPresetEntries,
    mcpPresetSelectedKey,
    mcpPresetWarnings,
    mcpPresetNpxDockerImage,
    setMcpPresetNpxDockerImage,
    discoveryConnectMode,
    setDiscoveryConnectMode,
    discoverServerIdHasSpaces,
    importSaving,
    parseCursorPresetJson,
    onMcpPresetServerChange,
    discoverExternalTools,
    discoverAfterZipImport,
    applyZipPackageToDiscoverForm,
    matchesZipDiscovery,
    resetZipDiscoverSession,
    importDiscoveredTools,
  }
}
