import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { useErrorMessage } from '../../localization/useErrorMessage'
import { apiRepairDetail } from '../../localization/apiError'
import { useTranslation } from '../../localization/useTranslation'
/**
 * A2AInputRequiredCard Component
 *
 * A question from the external A2A agent's task reaching TASK_STATE_INPUT_REQUIRED
 * (AppFactory-281), rendered from its tool journal record — same journal shape
 * AskHumanCard reads (an open tool_call is an open question with an answer box;
 * a paired tool_result shows Q+A), but this is a DIFFERENT subsystem: the
 * question is a durable a2a_task_state cursor at "awaiting_human", not an
 * in-process ask_human wait, and answering it POSTs to the a2a-specific route,
 * which continues the SAME A2A task_id (message/send) rather than closing an
 * ask_human pair. No time limit on answering — the pause survives a backend
 * restart via the cursor, not this component.
 */

import { useState } from 'react'
import { HelpCircle, Send, CheckCircle, XCircle, Loader2, AlertTriangle } from 'lucide-react'
import { apiFetch, readApiError } from '../../utils_api'
import { maskBrand } from '../../utils/brand'

function parseQuestion(call) {
  const raw = call?.data?.arguments
  if (raw == null) return {}
  if (typeof raw !== 'string') return raw
  try {
    return JSON.parse(raw)
  } catch {
    return { question: raw }
  }
}

function parseOutcome(result) {
  const raw = result?.data?.result
  if (raw == null) return null
  let parsed = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch {
      return { failed: false, text: raw }
    }
  }
  if (parsed && typeof parsed === 'object') {
    if (parsed.status === 'error') {
      return { failed: true, text: parsed.error }
    }
    return { failed: false, text: parsed.answer ?? JSON.stringify(parsed) }
  }
  return { failed: false, text: String(parsed) }
}

export default function A2AInputRequiredCard({ call, result, projectId }) {
  const { formatDate } = useLocaleFormat()
  const errorMessage = useErrorMessage()
  const t = useTranslation()
  const [answer, setAnswer] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [notResumed, setNotResumed] = useState(false)
  const [error, setError] = useState(null)
  const repairDetail = apiRepairDetail(error, 404, 409)

  const parsed = parseQuestion(call)
  const question = parsed.question || ''
  const agentName = parsed.agent_name
  const role = parsed.role
  const step = parsed.step
  const subtitleParts = [agentName, role, step].filter(Boolean)
  const outcome = parseOutcome(result)
  const timestamp = call?.created_at
    ? formatDate(call.created_at, { timeStyle: 'medium' })
    : null

  const submit = async () => {
    const text = answer.trim()
    if (!text || sending) return
    setSending(true)
    setError(null)
    try {
      const resp = await apiFetch(
        `/projects/${projectId}/a2a-human-input/${call?.data?.tool_call_id}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answer: text }),
        }
      )
      if (!resp.ok) throw await readApiError(resp)
      const body = await resp.json().catch(() => ({}))
      setNotResumed(body?.resumed === false)
      setSent(true)
    } catch (e) {
      setError(e)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex items-start gap-3 p-4 rounded-lg border bg-warning-soft border-warning-line">
      <HelpCircle className="w-5 h-5 mt-0.5 flex-shrink-0 text-warning" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-warning">
            {subtitleParts.length > 0
              ? t('projectsUi.input.asks', { agent: maskBrand(subtitleParts.join(' · ')) })
              : t('projectsUi.a2AInputRequiredCard.theExternalAgentAsks')}
          </span>
          {timestamp && <span className="text-xs text-ash">{timestamp}</span>}
        </div>
        <div className="mt-1 text-sm text-ink whitespace-pre-wrap break-words">
          {maskBrand(question)}
        </div>

        {outcome != null ? (
          <div className="mt-3 flex items-start gap-2 text-sm">
            {outcome.failed
              ? <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-danger" />
              : <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-success" />}
            <div className="text-graphite whitespace-pre-wrap break-words">
              {outcome.failed && !outcome.text ? t('projectsUi.input.closedWithoutAnswer') : maskBrand(outcome.text)}
            </div>
          </div>
        ) : sent ? (
          notResumed ? null : (
            <div className="mt-3 flex items-center gap-2 text-sm text-ash">
              <Loader2 className="w-4 h-4 animate-spin" />
              {t('projectsUi.a2AInputRequiredCard.answerSentResumingTheTask')}
            </div>
          )
        ) : (
          <div className="mt-3">
            <textarea
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit()
              }}
              placeholder={t('projectsUi.a2AInputRequiredCard.typeYourAnswer')}
              rows={2}
              disabled={sending}
              className="w-full text-sm rounded-md bg-paper border border-control-line text-ink p-2 disabled:bg-mist-soft disabled:text-ash"
            />
            <div className="mt-2">
              <button
                onClick={submit}
                disabled={sending || !answer.trim()}
                className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-md bg-action hover:bg-action-hover text-action-fg disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {sending
                  ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  : <Send className="w-3.5 h-3.5" />}
                {t('projects.tabs.answer')}
              </button>
            </div>
            {error && (
              <div role="alert" className="mt-2 text-xs text-danger whitespace-pre-wrap break-words">
                {errorMessage(error, 'projectsUi.input.sendFailed')}
                {repairDetail && <span className="block">{repairDetail}</span>}
              </div>
            )}
          </div>
        )}

        {notResumed && (
          <div className="mt-3 flex items-start gap-2 text-sm text-warning">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <div className="whitespace-pre-wrap break-words">
              {t('projectsUi.a2AInputRequiredCard.answerRecordedButTheTaskDidNotResumeAutomaticallyIt')}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
