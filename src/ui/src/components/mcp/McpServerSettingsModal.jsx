import { useState } from 'react'
import { X } from 'lucide-react'
import HeadersEditor from './HeadersEditor'
import { headersObjectToList } from '../../utils/mcp_cursor_preset'
import { maskBrand } from '../../utils/brand'
import { requestLimitFormValue, requestLimitForSave } from '../../utils/mcpRequestLimit'
import { useTranslation } from '../../localization/useTranslation'

// Match mcp_executor when fields are missing from the tool doc.
const RUNTIME_DEFAULT_MODE = 'http'
const RUNTIME_DEFAULT_TIMEOUT = '60'

function headersFromRuntime(rt) {
  const raw = rt?.headers
  if (Array.isArray(raw)) {
    return raw
      .filter((h) => h && typeof h === 'object')
      .map((h) => ({ name: String(h.name || ''), value: String(h.value || '') }))
  }
  if (raw && typeof raw === 'object') return headersObjectToList(raw)
  return []
}

export function formFromServerTools(tools) {
  const tool = (tools || []).find((t) => String(t?.tenant_id || '') !== '__system__') || (tools || [])[0]
  const rt = (tool?.metadata && tool.metadata.external_mcp) || {}
  const hadMode = rt.mode != null && String(rt.mode).trim() !== ''
  const hadTimeout = rt.timeout_seconds != null && rt.timeout_seconds !== ''
  const requestLimit = requestLimitFormValue(rt)
  return {
    endpoint: String(rt.endpoint || ''),
    mode: hadMode ? String(rt.mode) : RUNTIME_DEFAULT_MODE,
    timeout_seconds: hadTimeout ? String(rt.timeout_seconds) : RUNTIME_DEFAULT_TIMEOUT,
    max_request_bytes: requestLimit,
    hadMode,
    hadTimeout,
    hadRequestLimit: requestLimit !== '',
    headers: headersFromRuntime(rt),
  }
}

export default function McpServerSettingsModal({
  serverId,
  tenantId,
  isRoot = false,
  form,
  setForm,
  error,
  saving,
  onClose,
  onSave,
}) {
  const t = useTranslation()
  const [localError, setLocalError] = useState(null)
  const err = error || localError

  const submit = () => {
    setLocalError(null)
    const timeout = Number(form.timeout_seconds)
    if (!Number.isFinite(timeout) || timeout < 1) {
      setLocalError('Timeout must be a number >= 1')
      return
    }
    const requestLimit = requestLimitForSave(form.max_request_bytes, form.hadRequestLimit)
    if (requestLimit.error) {
      setLocalError(t('adminUi.requestLimitInvalid'))
      return
    }
    const mode = String(form.mode || '').trim()
    const body = {
      // Root may pass __system__ for in-place platform edits. Tenant_admin must
      // omit it so resolve uses their tenant and returns fork_required.
      ...(tenantId && (isRoot || tenantId !== '__system__') ? { tenant_id: tenantId } : {}),
      endpoint: String(form.endpoint || '').trim() || undefined,
      headers: (form.headers || []).filter((h) => (h.name || '').trim()),
    }
    // Do not invent mode/timeout on Save when the doc never stored them and the
    // user left the runtime-default display values untouched.
    if (form.hadMode || mode !== RUNTIME_DEFAULT_MODE) {
      body.mode = mode || undefined
    }
    if (form.hadTimeout || timeout !== Number(RUNTIME_DEFAULT_TIMEOUT)) {
      body.timeout_seconds = timeout
    }
    if (requestLimit.value !== undefined) {
      body.max_request_bytes = requestLimit.value
    }
    onSave(body)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/20 p-4">
      <div className="w-full max-w-lg bg-paper border border-hairline rounded-lg shadow-xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-hairline">
          <div className="min-w-0">
            <h2 className="text-sm font-medium text-ink truncate">{t('adminUi.serverSettings')}</h2>
            <p className="text-xs text-ash font-mono truncate">
              {maskBrand(serverId)} · {maskBrand(tenantId)}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-ash hover:text-ink p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-4 py-3 space-y-3">
          <label className="block text-xs text-ash">
            {t('adminUi.endpoint')}
            <input
              type="text"
              value={form.endpoint}
              onChange={(e) => setForm((f) => ({ ...f, endpoint: e.target.value }))}
              className="mt-1 w-full bg-paper border border-control-line rounded px-2 py-1.5 text-xs text-ink"
              placeholder="https://example.com/mcp"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <label className="block text-xs text-ash flex-1 min-w-40">
              {t('adminUi.mode')}
              <select
                value={form.mode}
                onChange={(e) => setForm((f) => ({ ...f, mode: e.target.value }))}
                className="mt-1 w-full bg-paper border border-control-line rounded px-2 py-1.5 text-xs text-ink"
              >
                <option value="http">http</option>
                <option value="streamable-http">streamable-http</option>
              </select>
            </label>
            <label className="block text-xs text-ash w-28">
              {t('adminUi.timeoutSeconds')}
              <input
                type="number"
                min={1}
                value={form.timeout_seconds}
                onChange={(e) => setForm((f) => ({ ...f, timeout_seconds: e.target.value }))}
                className="mt-1 w-full bg-paper border border-control-line rounded px-2 py-1.5 text-xs text-ink"
              />
            </label>
            <label className="block text-xs text-ash w-36">
              {t('adminUi.requestLimitBytes')}
              <input
                type="number"
                min={1}
                step={1}
                value={form.max_request_bytes}
                placeholder={t('adminUi.requestLimitNone')}
                onChange={(e) => setForm((f) => ({ ...f, max_request_bytes: e.target.value }))}
                className="mt-1 w-full bg-paper border border-control-line rounded px-2 py-1.5 text-xs text-ink"
              />
            </label>
          </div>
          <div>
            <div className="text-xs text-ash mb-1">{t('adminUi.httpHeaders')}</div>
            <HeadersEditor
              headers={form.headers}
              onChange={(headers) => setForm((f) => ({ ...f, headers }))}
            />
          </div>
          {err && (
            <div className="text-xs text-danger bg-danger-soft border border-danger-line rounded px-2 py-1.5">
              {maskBrand(err)}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 px-4 py-3 border-t border-hairline">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-graphite hover:text-ink"
          >
            {t('adminUi.cancel')}
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={saving}
            className="px-3 py-1.5 text-xs bg-action text-action-fg hover:bg-action-hover rounded disabled:opacity-50"
          >
            {saving ? t('adminUi.mcpServerSettingsModal.saving') : t('adminUi.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
