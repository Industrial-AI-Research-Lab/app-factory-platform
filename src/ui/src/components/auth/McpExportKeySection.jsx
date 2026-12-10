import { useCallback, useEffect, useState } from 'react'
import { Copy, Plus, Trash2, X } from 'lucide-react'
import { apiFetch, readApiError } from '../../utils_api'
import { maskBrand } from '../../utils/brand'
import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { useErrorMessage } from '../../localization/useErrorMessage'

export default function McpExportKeySection({ tenantId }) {
  const t = useTranslation()
  const { formatDate } = useLocaleFormat()
  const errorMessage = useErrorMessage()
  const [keys, setKeys] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [newName, setNewName] = useState('mcp-export')
  const [creating, setCreating] = useState(false)
  const [createdKey, setCreatedKey] = useState(null)
  const [copyDone, setCopyDone] = useState(false)

  const fetchKeys = useCallback(async () => {
    if (!tenantId) {
      setKeys([])
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await apiFetch(`/tenants/${tenantId}/mcp-export-keys`)
      if (!res.ok) {
        throw await readApiError(res)
      }
      const data = await res.json()
      setKeys(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(errorMessage(err, 'adminUi.exportKeysLoadFailed'))
      setKeys([])
    } finally {
      setLoading(false)
    }
  }, [tenantId, errorMessage])

  useEffect(() => {
    fetchKeys()
  }, [fetchKeys])

  const createKey = async () => {
    if (!tenantId) return
    const name = (newName || 'mcp-export').trim() || 'mcp-export'
    if (keys.some(k => (k.name || '').trim().toLowerCase() === name.toLowerCase())) {
      alert(t('adminUi.exportKeyExists', { name: maskBrand(name) }))
      return
    }
    setCreating(true)
    setError(null)
    try {
      const res = await apiFetch(`/tenants/${tenantId}/mcp-export-keys`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      if (!res.ok) {
        throw await readApiError(res)
      }
      const data = await res.json()
      setCreatedKey(data.api_key || '')
      setCopyDone(false)
      await fetchKeys()
    } catch (err) {
      alert(errorMessage(err, 'adminUi.exportKeyCreateFailed'))
    } finally {
      setCreating(false)
    }
  }

  const revokeKey = async (row) => {
    if (!confirm(t('adminUi.exportKeyRevokeConfirm', { name: maskBrand(row.name), id: row.id }))) return
    try {
      const res = await apiFetch(`/tenants/${tenantId}/mcp-export-keys/${row.id}`, { method: 'DELETE' })
      if (!res.ok && res.status !== 204) {
        throw await readApiError(res)
      }
      await fetchKeys()
    } catch (err) {
      alert(errorMessage(err, 'adminUi.exportKeyRevokeFailed'))
    }
  }

  const copyCreatedKey = async () => {
    if (!createdKey) return
    try {
      await navigator.clipboard.writeText(createdKey)
      setCopyDone(true)
      setTimeout(() => setCopyDone(false), 2000)
    } catch {
      alert(t('adminUi.exportKeyCopyFailed'))
    }
  }

  const closeCreatedModal = () => {
    setCreatedKey(null)
    setCopyDone(false)
  }

  return (
    <div className="mt-6 pt-4 border-t border-hairline">
      <h3 className="text-sm font-semibold text-ink mb-1">{t('adminUi.exportKeys')}</h3>
      <p className="text-xs text-ash mb-3">
        {t('adminUi.exportKeysHelp')}
      </p>

      {error && (
        <div className="text-xs text-danger mb-2">{maskBrand(error)}</div>
      )}

      <div className="flex flex-wrap items-end gap-2 mb-3">
        <label className="block flex-1 min-w-[140px]">
          <span className="text-xs text-ash">{t('adminUi.exportKeyName')}</span>
          <input
            type="text"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1"
            disabled={creating}
          />
        </label>
        <button
          type="button"
          onClick={createKey}
          disabled={creating || loading}
          className="px-3 py-1.5 text-xs bg-action text-action-fg hover:bg-action-hover rounded flex items-center gap-1 disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          {creating ? t('adminUi.creating') : t('adminUi.exportKeyNew')}
        </button>
      </div>

      {loading && <div className="text-xs text-ash">{t('adminUi.loading')}</div>}

      {!loading && keys.length === 0 && (
        <div className="text-xs text-ash">{t('adminUi.exportKeyEmpty')}</div>
      )}

      {!loading && keys.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-ash text-left border-b border-hairline">
                <th className="py-2 pr-2">{t('adminUi.a2AConfigurations.name')}</th>
                <th className="py-2 pr-2">{t('adminUi.identifier')}</th>
                <th className="py-2 pr-2">{t('adminUi.exportKeyCreatedAt')}</th>
                <th className="py-2 pr-2">{t('adminUi.exportKeyLastUsed')}</th>
                <th className="py-2 pr-2">{t('adminUi.enabled')}</th>
                <th className="py-2 text-right">{t('adminUi.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {keys.map(row => (
                <tr key={row.id} className="border-b border-hairline">
                  <td className="py-2 pr-2">{maskBrand(row.name)}</td>
                  <td className="py-2 pr-2 font-mono text-graphite">{row.id}</td>
                  <td className="py-2 pr-2 whitespace-nowrap">{formatDate(row.created_at) || '—'}</td>
                  <td className="py-2 pr-2 whitespace-nowrap">{formatDate(row.last_used_at) || '—'}</td>
                  <td className="py-2 pr-2">{row.enabled ? t('adminUi.yes') : t('adminUi.no')}</td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      onClick={() => revokeKey(row)}
                      className="px-2 py-1 text-danger hover:text-danger/80"
                      title={t('adminUi.exportKeyRevoke')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {createdKey && (
        <div className="fixed inset-0 bg-scrim/20 flex items-center justify-center z-50">
          <div className="bg-paper border border-hairline rounded-lg w-full max-w-lg p-6 mx-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold">{t('adminUi.exportKeyCreated')}</h2>
              <button type="button" onClick={closeCreatedModal} aria-label={t('adminUi.close')}>
                <X className="w-5 h-5 text-ash hover:text-ink" />
              </button>
            </div>
            <p className="text-sm text-danger mb-3">
              {t('adminUi.exportKeyCopyNow')}
            </p>
            <pre className="bg-canvas border border-hairline rounded p-3 text-xs font-mono break-all text-ink mb-4 max-h-32 overflow-auto">
              {createdKey}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={copyCreatedKey}
                className="px-4 py-2 text-xs bg-paper border border-hairline hover:bg-mist-soft rounded flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" />
                {copyDone ? t('adminUi.exportKeyCopied') : t('adminUi.copy')}
              </button>
              <button
                type="button"
                onClick={closeCreatedModal}
                className="px-4 py-2 text-xs bg-action text-action-fg hover:bg-action-hover rounded"
              >
                {t('adminUi.exportKeyDone')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
