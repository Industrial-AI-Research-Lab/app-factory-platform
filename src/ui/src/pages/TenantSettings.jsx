import { useCallback, useEffect, useState } from 'react'
import { maskBrand } from '../utils/brand'
import { Building2, RefreshCw } from 'lucide-react'
import McpExportKeySection from '../components/auth/McpExportKeySection'
import TenantSettingsPanel from '../components/tenant/TenantSettingsPanel'
import PluginsCard from '../components/tenant/PluginsCard'
import { useAuth } from '../hooks/useAuth.jsx'
import { apiFetch, readApiError } from '../utils_api'
import { buildSettingsPayload, normalizeSettings } from './tenantManagementUtils'
import { useTranslation } from '../localization/useTranslation'
import { adminApiDetail } from '../localization/adminEntityCopy'

export default function TenantSettings() {
  const t = useTranslation()
  const { user } = useAuth()
  const tenantId = user?.tenant_id || ''
  const canManageExportKey = user?.role === 'root' || user?.role === 'tenant_admin'
  const [form, setForm] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadError, setError] = useState(null)
  const error = loadError && adminApiDetail(t, loadError, 'adminUi.failedToLoadTenantSettings')
  // Non-null while a plugin's config JSON is unparseable — blocks Save so a
  // broken config never reaches the PUT (the backend would drop it to
  // "not configured" rather than reject it).
  const [pluginConfigError, setPluginConfigError] = useState(null)
  // Bumped on every settings load so the Plugins card remounts and re-seeds its
  // config editors from fresh server state on Refresh. A Save doesn't bump it —
  // that path keeps the editors as the user left them.
  const [reloadKey, setReloadKey] = useState(0)

  const fetchSettings = useCallback(async () => {
    if (!tenantId) {
      setError({ translationKey: 'adminUi.accountWithoutTenant' })
      setForm(null)
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)
    try {
      const res = await apiFetch(`/tenants/${tenantId}/settings`)
      if (!res.ok) {
        throw await readApiError(res)
      }
      const data = await res.json()
      setForm(normalizeSettings(data))
      setReloadKey(k => k + 1)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [tenantId])

  useEffect(() => {
    fetchSettings()
  }, [fetchSettings])

  const updateField = (field, value) => {
    setForm(prev => {
      const current = prev || normalizeSettings()
      const next = { ...current, [field]: value }
      return next
    })
  }

  const saveSettings = async () => {
    if (!tenantId || !form) return
    const payload = buildSettingsPayload(form)
    if (Object.keys(payload).length === 0) {
      alert(t('adminUi.noChangedFieldsToSave'))
      return
    }

    setSaving(true)
    try {
      const res = await apiFetch(`/tenants/${tenantId}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        throw await readApiError(res, 'Failed to save tenant settings')
      }
      const updated = await res.json()
      setForm(normalizeSettings(updated))
    } catch (err) {
      alert(t('adminUi.saveFailed', { value1: maskBrand(err.message) }))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">

      <main className="max-w-4xl mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Building2 className="w-5 h-5" />
            {t('adminUi.tenantSettings')}
          </h1>
          <button
            onClick={fetchSettings}
            disabled={loading}
            className="px-3 py-1.5 text-xs bg-paper border border-hairline hover:bg-mist-soft rounded flex items-center gap-1 disabled:opacity-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t('adminUi.refresh')}
          </button>
        </div>

        <div className="text-xs text-ash mb-4">
          {t('adminUi.tenantIdentifier')} <span className="font-mono text-graphite">{tenantId || 'N/A'}</span>
        </div>

        {error && (
          <div className="bg-danger-soft border border-danger-line text-danger px-4 py-2 rounded mb-4 text-sm">
            {maskBrand(error)}
          </div>
        )}
        {loading && <div className="text-ash text-sm">{t('adminUi.loading')}</div>}

        {!loading && !error && form && (
          <div className="bg-paper border border-hairline rounded-lg p-4">
            <TenantSettingsPanel
              tenantId={tenantId}
              key={reloadKey}
              form={form}
              saving={saving}
              saveDisabled={!!pluginConfigError}
              onFieldChange={updateField}
              onSave={saveSettings}
            >
              <PluginsCard
                key={reloadKey}
                plugins={form.plugins || {}}
                onChange={next => updateField('plugins', next)}
                onErrorChange={setPluginConfigError}
              />
            </TenantSettingsPanel>
            {canManageExportKey && <McpExportKeySection tenantId={tenantId} />}
          </div>
        )}
      </main>
    </div>
  )
}

