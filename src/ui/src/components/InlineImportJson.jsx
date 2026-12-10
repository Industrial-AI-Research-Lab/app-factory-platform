import { useState } from 'react'
import { Upload, AlertTriangle, X } from 'lucide-react'
import { apiFetch, readApiError } from '../utils_api'
import { maskBrand } from '../utils/brand'
import useAuth from '../hooks/useAuth'
import { useTranslation } from '../localization/useTranslation'
import { useLocaleFormat } from '../localization/useLocaleFormat'
import { useErrorMessage } from '../localization/useErrorMessage'
import { apiRepairDetail } from '../localization/apiError'
import { bundleActionLabel, bundleKindLabel, inlineBundleApplyPrompt } from '../localization/adminEntityCopy'

const ALL_KINDS = ['agents', 'workflows', 'tools', 'run_configurations', 'a2a_servers']

const ACTION_STYLE = {
  insert: 'bg-success-soft text-success',
  update: 'bg-info-soft text-info',
  skip: 'bg-mist text-ink',
  error: 'bg-danger-soft text-danger',
}

// Pure parser. Accepts three shapes and always returns the slice
// for `kind` plus a summary of what else was in the input.
//   1. Full bundle:  { items: { agents: [...], workflows: [...], ... } }
//   2. Array:        [ {...}, {...} ]
//   3. Single obj:   { _id, name, ... }
// Throws on non-object input.
export function parseImportInput(raw, kind) {
  if (raw === null || typeof raw !== 'object') {
    throw new Error('Input is not a JSON object')
  }

  if (!Array.isArray(raw) && raw.items && typeof raw.items === 'object') {
    const items = Array.isArray(raw.items[kind]) ? raw.items[kind] : []
    const ignored = {}
    for (const k of ALL_KINDS) {
      if (k === kind) continue
      const arr = raw.items[k]
      if (Array.isArray(arr) && arr.length > 0) {
        ignored[k] = arr.length
      }
    }
    return { items, ignored }
  }

  if (Array.isArray(raw)) {
    return { items: raw, ignored: {} }
  }

  return { items: [raw], ignored: {} }
}

function buildMiniBundle(items, kind) {
  const bundle = { items: {} }
  for (const k of ALL_KINDS) {
    bundle.items[k] = k === kind ? items : []
  }
  return bundle
}

export default function InlineImportJson({ kind, onImported }) {
  const t = useTranslation()
  const { formatNumber } = useLocaleFormat()
  const errorMessage = useErrorMessage()
  const { user } = useAuth()
  const tenantId = user?.tenant_id || ''
  const title = t(kind === 'tools' ? 'adminUi.importTool' : 'adminUi.importAgent')
  const isSystem = kind === 'tools' && user?.role === 'root'

  const [open, setOpen] = useState(false)
  const [rawText, setRawText] = useState('')
  const [parsed, setParsed] = useState(null)
  const [parseError, setParseError] = useState(null)
  const [preview, setPreview] = useState(null)
  const [previewing, setPreviewing] = useState(false)
  const [applying, setApplying] = useState(false)
  const [applyResult, setApplyResult] = useState(null)
  const [failure, setFailure] = useState(null)

  const reset = () => {
    setRawText('')
    setParsed(null)
    setParseError(null)
    setPreview(null)
    setApplyResult(null)
    setFailure(null)
  }

  const close = () => {
    setOpen(false)
    reset()
  }

  const doParse = (text) => {
    setParsed(null)
    setParseError(null)
    setPreview(null)
    setApplyResult(null)
    try {
      const obj = JSON.parse(text)
      const { items, ignored } = parseImportInput(obj, kind)
      if (items.length === 0) {
        const otherKinds = Object.keys(ignored)
        if (otherKinds.length > 0) {
          const list = otherKinds
            .map(k => bundleKindLabel(t, k) + ' (' + formatNumber(ignored[k]) + ')')
            .join(', ')
          setParseError(t('adminUi.importJsonFoundOthers', { list }))
        } else {
          setParseError(t('adminUi.importJsonNoItems'))
        }
        return
      }
      setParsed({ items, ignored })
    } catch (e) {
      setParseError(t('adminUi.importJsonInvalid', { message: e.message }))
    }
  }

  const handleFile = async (file) => {
    if (!file) return
    try {
      const text = await file.text()
      setRawText(text)
      doParse(text)
    } catch (e) {
      setParseError(t('adminUi.importJsonReadFailed', { message: e.message }))
    }
  }

  const doPreview = async () => {
    if (!parsed || !tenantId) return
    setPreviewing(true)
    setFailure(null)
    setPreview(null)
    try {
      const bundle = buildMiniBundle(parsed.items, kind)
      const res = await apiFetch('/admin/config-bundle/dry-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bundle, target_tenant_id: tenantId }),
      })
      if (!res.ok) {
        throw await readApiError(res)
      }
      setPreview(await res.json())
    } catch (e) {
      setFailure(e)
    } finally {
      setPreviewing(false)
    }
  }

  const doApply = async () => {
    if (!parsed || !preview || !tenantId) return
    const summary = preview.summary?.[kind] || {}
    const writeCount = (summary.insert || 0) + (summary.update || 0)
    if (!confirm(inlineBundleApplyPrompt(t, tenantId, writeCount, isSystem))) return
    setApplying(true)
    setFailure(null)
    try {
      const bundle = buildMiniBundle(parsed.items, kind)
      const res = await apiFetch('/admin/config-bundle/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bundle, target_tenant_id: tenantId }),
      })
      if (!res.ok) {
        throw await readApiError(res)
      }
      setApplyResult(await res.json())
      if (onImported) onImported()
    } catch (e) {
      setFailure(e)
    } finally {
      setApplying(false)
    }
  }

  const error = failure && errorMessage(failure)
  const repairDetail = failure && apiRepairDetail(failure, 400, 422)

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="px-3 py-1.5 text-xs bg-paper border border-hairline hover:bg-mist-soft rounded flex items-center gap-1"
        title={title}
      >
        <Upload className="w-3.5 h-3.5" /> {t('adminUi.importJson')}
      </button>

      {open && (
        <div className="fixed inset-0 bg-scrim/20 z-50 flex items-start justify-center p-4 py-10 overflow-y-auto">
          <div className="bg-paper border border-hairline rounded-lg w-full max-w-3xl">
            <div className="px-5 py-3 border-b border-hairline flex items-center justify-between">
              <h2 className="text-lg font-semibold text-ink">
                {title}
              </h2>
              <button onClick={close} aria-label={t('adminUi.close')} className="text-ash hover:text-ink">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-sm text-ash">
                {t('adminUi.importJsonHelp')}{' '}
                {isSystem ? t('adminUi.importJsonTargetSystem') : t('adminUi.importJsonTargetTenant', { tenant: tenantId })}
              </p>

              <input
                type="file"
                accept="application/json,.json"
                onChange={e => handleFile(e.target.files?.[0] || null)}
                className="max-w-full text-sm text-graphite file:mr-2 file:px-3 file:py-1.5 file:rounded file:border file:border-solid file:border-control-line file:bg-paper file:text-ink file:hover:bg-mist-soft"
              />

              <textarea
                value={rawText}
                onChange={e => setRawText(e.target.value)}
                onBlur={() => rawText && doParse(rawText)}
                placeholder={t('adminUi.importJsonExample', { kind })}
                rows={8}
                className="code-input w-full rounded border px-3 py-2 font-mono text-sm"
              />
              {rawText && !parsed && !parseError && (
                <button onClick={() => doParse(rawText)} className="px-3 py-1.5 text-xs bg-paper border border-hairline hover:bg-mist-soft rounded">
                  {t('adminUi.importJsonParse')}
                </button>
              )}

              {parseError && (
                <div className="p-3 bg-danger-soft border border-danger-line rounded text-danger text-sm flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span>{maskBrand(parseError)}</span>
                </div>
              )}

              {parsed && (
                <div className="bg-paper border border-hairline rounded p-3 space-y-2">
                  <div className="text-sm text-ink">
                    {t('adminUi.importJsonReady', { amount: formatNumber(parsed.items.length) })}
                  </div>
                  {Object.keys(parsed.ignored).length > 0 && (
                    <div className="p-2 bg-warning-soft border border-warning-line rounded text-warning text-xs flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                      <div>
                        <div className="font-medium mb-1">{t('adminUi.importJsonOtherKinds')}</div>
                        <ul className="list-disc list-inside">
                          {Object.entries(parsed.ignored).map(([k, n]) => (
                            <li key={k}>{t('adminUi.importJsonOtherKind', { kind: bundleKindLabel(t, k), amount: formatNumber(n) })}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      onClick={doPreview}
                      disabled={previewing}
                      className="px-3 py-1.5 text-xs bg-action text-action-fg hover:bg-action-hover disabled:opacity-50 rounded"
                    >
                      {previewing ? t('adminUi.previewing') : t('adminUi.importJsonPreview')}
                    </button>
                    {preview && !applyResult && (
                      <button
                        onClick={doApply}
                        disabled={applying}
                        className="px-3 py-1.5 text-xs bg-action text-action-fg hover:bg-action-hover disabled:opacity-50 rounded"
                      >
                        {applying ? t('adminUi.applying') : t('adminUi.apply')}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3 bg-danger-soft border border-danger-line rounded text-danger text-sm flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <div className="min-w-0 break-words">
                    <span>{maskBrand(error)}</span>
                    {repairDetail && <p>{repairDetail}</p>}
                  </div>
                </div>
              )}

              {preview && <DiffResult result={preview} kind={kind} label={t('adminUi.importPreview')} />}
              {applyResult && <DiffResult result={applyResult} kind={kind} label={t('adminUi.importApplied')} />}
            </div>

            <div className="px-5 py-3 border-t border-hairline flex justify-end">
              <button onClick={close} className="px-3 py-1.5 text-xs bg-paper border border-hairline hover:bg-mist-soft rounded">
                {applyResult ? t('adminUi.close') : t('adminUi.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function DiffResult({ result, kind, label }) {
  const t = useTranslation()
  const { formatNumber } = useLocaleFormat()
  const items = result.items?.[kind] || []
  const counts = result.summary?.[kind]
  if (!counts || counts.total === 0) {
    return (
      <div className="bg-paper border border-hairline rounded p-3 text-sm text-ash">
        {t('adminUi.importNoChanges', { label })}
      </div>
    )
  }
  return (
    <div className="bg-paper rounded border border-hairline overflow-hidden">
      <div className="px-3 py-2 bg-mist-soft text-sm text-ink">
        <span className="font-medium">{label} — {bundleKindLabel(t, kind)}</span>
        <span className="ml-3 text-ash">
          {t('adminUi.bundleTotal')}{formatNumber(counts.total)} {t('adminUi.bundleInsert')}{formatNumber(counts.insert)} {t('adminUi.bundleUpdate')}{formatNumber(counts.update)} {t('adminUi.bundleSkip')}{formatNumber(counts.skip)} {t('adminUi.bundleError')}{formatNumber(counts.error)}
        </span>
      </div>
      <table className="w-full text-sm">
        <thead className="bg-paper text-ash text-xs uppercase">
          <tr>
            <th className="px-3 py-2 text-left w-24">{t('adminUi.action')}</th>
            <th className="px-3 py-2 text-left">_id</th>
            <th className="px-3 py-2 text-left">{t('adminUi.detail')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {items.map((it, i) => (
            <tr key={i}>
              <td className="px-3 py-2">
                <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${ACTION_STYLE[it.action] || 'bg-ash text-ink'}`}>
                  {bundleActionLabel(t, it.action)}
                </span>
              </td>
              <td className="px-3 py-2 font-mono text-ink">{it._id}</td>
              <td className="px-3 py-2 text-graphite">
                {it.action === 'error' && <span className="text-danger">{maskBrand(it.error)}</span>}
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
                {it.ref_notes && it.ref_notes.length > 0 && (
                  <ul className="mt-1 ml-4 text-xs text-warning list-disc list-inside">
                    {it.ref_notes.map((n, j) => <li key={j}>{maskBrand(n)}</li>)}
                  </ul>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
