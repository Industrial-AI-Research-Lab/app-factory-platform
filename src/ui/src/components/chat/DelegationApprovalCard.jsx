import { useTranslation } from '../../localization/useTranslation'
import { useState } from 'react'
import { maskBrand } from '../../utils/brand'
import Button from '../ui/Button'

// "__default____coscientist_planner@proj-id" -> "coscientist_planner"
function cleanAgent(id) {
  let s = String(id || '')
  s = s.split('@')[0]
  const idx = s.lastIndexOf('__')
  if (idx >= 0) s = s.slice(idx + 2)
  return s || 'agent'
}

function formatOutput(output) {
  if (output == null) return ''
  if (typeof output === 'string') return output
  try {
    return JSON.stringify(output, null, 2)
  } catch {
    return String(output)
  }
}

/**
 * AppFactory-154 — transient card for a human-in-the-loop delegation review gate.
 * The gate is ephemeral (not in the messages collection); the parent drives it
 * from the live `approval_requested` SSE event and supplies onApprove/onReject,
 * which resolve the approval by its approval_id.
 */
export default function DelegationApprovalCard({ approval, onApprove, onReject, onRefresh }) {
  const t = useTranslation()
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [needsRefresh, setNeedsRefresh] = useState(false)

  const gate = approval?.data?.data || approval?.data || {}
  const dele = gate.delegation || {}
  const child = maskBrand(cleanAgent(dele.child_agent))
  const attempt = Number(dele.attempt || 0)
  const output = formatOutput(dele.output)

  const decide = async (handler) => {
    if (busy || needsRefresh) return
    setBusy(true)
    setError('')
    try {
      const result = await handler?.()
      if (result?.ok !== true) {
        setError(result?.error || 'The decision was not confirmed. Review the refreshed card before trying again.')
        setNeedsRefresh(result?.refreshed !== true)
      } else {
        setRejecting(false)
        setReason('')
      }
    } catch {
      setError('The outcome is unknown. Refresh this review before another decision.')
      setNeedsRefresh(true)
    } finally { setBusy(false) }
  }
  const refresh = async () => {
    if (busy) return
    setBusy(true)
    try {
      if (await onRefresh?.()) { setNeedsRefresh(false); setError('') }
      else setError('The review could not be refreshed. Try refreshing again before deciding.')
    } catch { setError('The review could not be refreshed. Try again before deciding.') }
    finally { setBusy(false) }
  }

  return (
    <div className="rounded-lg border border-warning-line bg-paper shadow-lg p-3 text-sm backdrop-blur">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-warning font-medium">{t('projectsUi.delegationApprovalCard.delegationReview')}</span>
        <span className="text-ash">·</span>
        <span className="text-ink">{child}</span>
        {attempt > 0 && (
          <span className="text-xs text-warning rounded bg-warning-soft px-1.5 py-0.5">{t('projectsUi.delegationApprovalCard.revision', { attempt })}</span>
        )}
      </div>
      <div className="text-xs text-ash mb-2">
        {t('projectsUi.delegationApprovalCard.reviewChild', { child })}
      </div>
      {output && (
        <pre className="max-h-56 overflow-auto rounded bg-canvas border border-hairline p-2 text-xs text-ink whitespace-pre-wrap break-words">{maskBrand(output)}</pre>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-danger">{maskBrand(error)}</p>}
      {needsRefresh && <Button variant="secondary" size="sm" disabled={busy} onClick={refresh} className="mt-2">Refresh review</Button>}
      {!rejecting ? (
        <div className="flex gap-2 mt-3">
          <button
            disabled={busy || needsRefresh}
            onClick={() => decide(onApprove)}
            className="px-3 py-1.5 rounded bg-action hover:bg-action-hover text-action-fg text-xs font-medium disabled:opacity-50"
          >{t('projectsUi.delegationApprovalCard.approve')}</button>
          <button
            disabled={busy || needsRefresh}
            onClick={() => setRejecting(true)}
            className="px-3 py-1.5 rounded bg-paper border border-hairline hover:bg-mist-soft text-ink text-xs font-medium disabled:opacity-50"
          >{t('projectsUi.delegationApprovalCard.reject')}</button>
        </div>
      ) : (
        <div className="mt-3">
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder={t('projectsUi.delegationApprovalCard.whatShouldTheAgentChangeSentBackAsFeedbackFor')}
            className="w-full rounded bg-paper border border-control-line p-2 text-xs text-ink"
          />
          <div className="flex gap-2 mt-2">
            <button
              disabled={busy || needsRefresh}
              onClick={() => decide(() => onReject?.(reason.trim()))}
              className="px-3 py-1.5 rounded bg-danger-fill hover:bg-danger-fill/90 text-danger-fg text-xs font-medium disabled:opacity-50"
            >{t('projectsUi.delegationApprovalCard.sendRejection')}</button>
            <button
              disabled={busy}
              onClick={() => { setRejecting(false); setReason('') }}
              className="px-3 py-1.5 rounded bg-paper border border-hairline hover:bg-mist-soft text-ink text-xs disabled:opacity-50"
            >{t('common.cancel')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
