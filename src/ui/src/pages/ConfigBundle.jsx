import { useEffect, useState, useCallback } from 'react'
import { Download, Upload, Play, AlertTriangle, Check } from 'lucide-react'
import { maskBrand } from '../utils/brand'
import { apiFetch, readApiError } from '../utils_api'
import useAuth from '../hooks/useAuth'
import { useTranslation } from '../localization/useTranslation'
import { adminApiDetail, bundleActionLabel, bundleApplyPrompt, bundleKindLabel, bundleTargetTenant } from '../localization/adminEntityCopy'
import { useLocaleFormat } from '../localization/useLocaleFormat'

const ACTION_STYLE = {
  insert: 'bg-success-soft text-success',
  update: 'bg-info-soft text-info',
  skip: 'bg-mist text-ink',
  error: 'bg-danger-soft text-danger',
}

const KINDS = ['agents', 'workflows', 'tools', 'run_configurations', 'a2a_servers']

function summaryRowOk(counts) {
  return counts && (counts.total || 0) > 0
}

export default function ConfigBundle() {
  const t = useTranslation()
  const { formatNumber } = useLocaleFormat()
  const { user } = useAuth()
  const isRoot = user?.role === 'root'
  const ownTenantId = user?.tenant_id || ''

  const [tenants, setTenants] = useState([])
  const [tenantsLoading, setTenantsLoading] = useState(true)
  const [tenantsError, setTenantsError] = useState(null)

  // Export state
  const [exportTenantId, setExportTenantId] = useState('')
  const [exporting, setExporting] = useState(false)

  // Import state
  const [bundleFile, setBundleFile] = useState(null)
  const [bundleData, setBundleData] = useState(null)
  const [importTenantId, setImportTenantId] = useState('')
  const [preview, setPreview] = useState(null)
  const [previewing, setPreviewing] = useState(false)
  const [applying, setApplying] = useState(false)
  const [applyResult, setApplyResult] = useState(null)
  const [error, setError] = useState(null)

  const fetchTenants = useCallback(async () => {
    if (!isRoot) {
      setTenantsLoading(false)
      return
    }
    setTenantsLoading(true)
    setTenantsError(null)
    try {
      const res = await apiFetch('/tenants/')
      if (!res.ok) {
        throw await readApiError(res)
      }
      setTenants(await res.json() || [])
    } catch (err) {
      setTenantsError(err)
    } finally {
      setTenantsLoading(false)
    }
  }, [isRoot])

  useEffect(() => {
    if (!isRoot && ownTenantId) {
      setExportTenantId(ownTenantId)
      setImportTenantId(ownTenantId)
    }
    fetchTenants()
  }, [fetchTenants, isRoot, ownTenantId])

  const handleExport = async () => {
    if (!exportTenantId) return
    setExporting(true)
    setError(null)
    try {
      const res = await apiFetch(
        `/admin/config-bundle/export?tenant_id=${encodeURIComponent(exportTenantId)}`
      )
      if (!res.ok) {
        throw await readApiError(res)
      }
      const data = await res.json()
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${exportTenantId}-bundle.json`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err)
    } finally {
      setExporting(false)
    }
  }

  const handleFileSelect = async (file) => {
    setBundleFile(file)
    setBundleData(null)
    setPreview(null)
    setApplyResult(null)
    setError(null)
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      if (typeof parsed !== 'object' || parsed === null) {
        throw new Error('Bundle file is not a JSON object')
      }
      setBundleData(parsed)
    } catch (err) {
      setError(new Error(t('adminUi.failedToParseBundle', { message: err.message })))
      setBundleFile(null)
    }
  }

  const handlePreview = async () => {
    if (!bundleData || !importTenantId) return
    setPreviewing(true)
    setError(null)
    setPreview(null)
    setApplyResult(null)
    try {
      const res = await apiFetch('/admin/config-bundle/dry-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bundle: bundleData,
          target_tenant_id: importTenantId,
        }),
      })
      if (!res.ok) {
        throw await readApiError(res)
      }
      setPreview(await res.json())
    } catch (err) {
      setError(err)
    } finally {
      setPreviewing(false)
    }
  }

  const handleApply = async () => {
    if (!bundleData || !importTenantId || !preview) return
    const summary = preview.summary || {}
    const writeCount = Object.values(summary).reduce(
      (acc, s) => acc + (s.insert || 0) + (s.update || 0), 0
    )
    const toolItems = preview.items?.tools || []
    const toolsToSystem = toolItems.some(
      (it) => it.target_tenant_id === '__system__' && (it.action === 'insert' || it.action === 'update')
    )
    if (!confirm(bundleApplyPrompt(t, importTenantId, writeCount, toolsToSystem))) return
    setApplying(true)
    setError(null)
    setApplyResult(null)
    try {
      const res = await apiFetch('/admin/config-bundle/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bundle: bundleData,
          target_tenant_id: importTenantId,
        }),
      })
      if (!res.ok) {
        throw await readApiError(res)
      }
      setApplyResult(await res.json())
    } catch (err) {
      setError(err)
    } finally {
      setApplying(false)
    }
  }

  const renderResult = (result, label) => {
    if (!result) return null
    const items = result.items || {}
    const summary = result.summary || {}
    return (
      <div className="mt-6 space-y-4">
        <h3 className="text-lg font-semibold text-ink">{label} → {result.target_tenant_id}</h3>
        {KINDS.map(kind => {
          if (!summaryRowOk(summary[kind])) return null
          const counts = summary[kind]
          return (
            <div key={kind} className="bg-paper rounded-lg border border-hairline overflow-hidden">
              <div className="px-4 py-2 bg-mist-soft text-sm text-ink">
                <span className="font-medium">{bundleKindLabel(t, kind)}</span>
                <span className="ml-3 text-ash">
                  {t('adminUi.bundleTotal')}{formatNumber(counts.total)} {t('adminUi.bundleInsert')}{formatNumber(counts.insert)} {t('adminUi.bundleUpdate')}{formatNumber(counts.update)} {t('adminUi.bundleSkip')}{formatNumber(counts.skip)} {t('adminUi.bundleError')}{formatNumber(counts.error)}
                </span>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-paper text-ash text-xs uppercase">
                  <tr>
                    <th className="px-3 py-2 text-left w-24">{t('adminUi.action')}</th>
                    <th className="px-3 py-2 text-left">_id</th>
                    <th className="px-3 py-2 text-left">{t('adminUi.target')}</th>
                    <th className="px-3 py-2 text-left">{t('adminUi.detail')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {(items[kind] || []).map((it, i) => (
                    <tr key={i} className="hover:bg-mist-soft">
                      <td className="px-3 py-2">
                        <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${ACTION_STYLE[it.action] || 'bg-ash text-ink'}`}>
                          {bundleActionLabel(t, it.action)}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono text-ink">{it._id}</td>
                      <td className="px-3 py-2 font-mono text-xs text-ash">
                        {bundleTargetTenant(it, result)}
                      </td>
                      <td className="px-3 py-2 text-graphite">
                        {it.action === 'error' && (
                          <span className="text-danger">{maskBrand(it.error)}</span>
                        )}
                        {it.action === 'update' && it.diff && it.diff.length > 0 && (
                          <details className="cursor-pointer">
                            <summary className="text-graphite select-none">{formatNumber(it.diff.length)} {t('adminUi.fieldsChanged')}</summary>
                            <ul className="mt-1 ml-4 text-xs text-ash list-disc list-inside">
                              {it.diff.map((d, j) => (
                                <li key={j}><code className="font-mono">{d.field}</code></li>
                              ))}
                            </ul>
                          </details>
                        )}
                        {it.action === 'update' && (!it.diff || it.diff.length === 0) && (
                          <span className="text-ash italic">{t('adminUi.noFieldChangesAuditRefreshOnly')}</span>
                        )}
                        {it.status === 'success' && (
                          <span className="inline-flex items-center gap-1 text-success ml-2">
                            <Check className="w-3 h-3" /> {t('adminUi.applied')}
                          </span>
                        )}
                        {it.ref_notes && it.ref_notes.length > 0 && (
                          <ul className="mt-1 ml-4 text-xs text-warning list-disc list-inside">
                            {it.ref_notes.map((n, j) => (
                              <li key={j}>{maskBrand(n)}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-canvas">
      <div className="px-8 py-6 border-b border-hairline">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-ink">{t('adminUi.configurationBundle')}</h1>
        </div>
      </div>

      <div className="max-w-5xl mx-auto p-6">
        <p className="text-ash mb-6">
          {t('adminUi.exportTenantConfigurationsToAJsonBundle')}
        </p>

        {tenantsError && (
          <div className="mb-4 p-3 bg-danger-soft border border-danger-line rounded text-danger text-sm flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span>{adminApiDetail(t, tenantsError)}</span>
          </div>
        )}
        {error && (
          <div className="mb-4 p-3 bg-danger-soft border border-danger-line rounded text-danger text-sm flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span>{adminApiDetail(t, error)}</span>
          </div>
        )}

        {/* Import section */}
        <section className="bg-paper border border-hairline rounded-lg p-5 mb-6">
          <h2 className="text-lg font-semibold text-ink mb-3 flex items-center gap-2">
            <Upload className="w-4 h-4" /> {t('adminUi.importBundle')}
          </h2>

          <div className="space-y-3">
            <div>
              <label className="block text-sm text-ash mb-1">{t('adminUi.bundleFile')}</label>
              <input
                type="file"
                accept=".json,application/json"
                onChange={e => handleFileSelect(e.target.files?.[0] || null)}
                className="text-sm text-graphite file:mr-3 file:px-3 file:py-1.5 file:bg-paper file:text-ink file:border file:border-solid file:border-hairline file:rounded hover:file:bg-mist-soft"
              />
              {bundleFile && (
                <div className="mt-1 text-xs text-ash">
                  {bundleFile.name} · {Math.round(bundleFile.size / 1024)} {t('adminUi.kilobytes')}
                  {bundleData?.exported_from && t('adminUi.exportedFrom', { exported_from: bundleData.exported_from })}
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm text-ash mb-1">{t('adminUi.targetTenant')}</label>
              {isRoot ? (
                <select
                  value={importTenantId}
                  onChange={e => setImportTenantId(e.target.value)}
                  disabled={tenantsLoading}
                  className="bg-paper border border-control-line rounded px-3 py-2 text-ink text-sm"
                >
                  <option value="">{t('adminUi.selectTenant')}</option>
                  {tenants.map(t => (
                    <option key={t.id} value={t.id}>{maskBrand(t.name)} ({t.id})</option>
                  ))}
                </select>
              ) : (
                <div className="bg-mist-soft border border-hairline rounded px-3 py-2 text-graphite text-sm">
                  <code className="font-mono text-ink">{ownTenantId}</code>
                </div>
              )}
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={handlePreview}
                disabled={!bundleData || !importTenantId || previewing}
                className="inline-flex items-center gap-2 bg-paper border border-hairline hover:bg-mist-soft disabled:bg-mist disabled:border-transparent disabled:text-ash text-ink text-sm font-medium px-4 py-2 rounded transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                {previewing ? t('adminUi.previewing') : t('adminUi.previewDryRun')}
              </button>
              <button
                onClick={handleApply}
                disabled={!preview || applying}
                className="bg-action hover:bg-action-hover disabled:bg-mist disabled:text-ash text-action-fg text-sm font-medium px-4 py-2 rounded transition-colors"
              >
                {applying ? t('adminUi.applying') : t('adminUi.apply')}
              </button>
            </div>
          </div>

          {renderResult(preview, t('adminUi.importPreview'))}
          {renderResult(applyResult, 'Apply result')}
        </section>

        {/* Export section */}
        <section className="bg-paper border border-hairline rounded-lg p-5">
          <h2 className="text-lg font-semibold text-ink mb-3 flex items-center gap-2">
            <Download className="w-4 h-4" /> {t('adminUi.exportTenant')}
          </h2>
          <div className="flex gap-3 items-center">
            {isRoot ? (
              <select
                value={exportTenantId}
                onChange={e => setExportTenantId(e.target.value)}
                disabled={tenantsLoading || exporting}
                className="bg-paper border border-control-line rounded px-3 py-2 text-ink text-sm"
              >
                <option value="">{t('adminUi.selectTenant')}</option>
                {tenants.map(t => (
                  <option key={t.id} value={t.id}>{maskBrand(t.name)} ({t.id})</option>
                ))}
              </select>
            ) : (
              <div className="bg-mist-soft border border-hairline rounded px-3 py-2 text-graphite text-sm">
                {t('adminUi.tenant')} <code className="font-mono text-ink">{ownTenantId}</code>
              </div>
            )}
            <button
              onClick={handleExport}
              disabled={!exportTenantId || exporting}
              className="bg-action hover:bg-action-hover disabled:bg-mist disabled:text-ash text-action-fg text-sm font-medium px-4 py-2 rounded transition-colors"
            >
              {exporting ? t('adminUi.exporting') : t('adminUi.downloadBundle')}
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
