import { useTranslation } from '../localization/useTranslation'
import { useLocaleFormat } from '../localization/useLocaleFormat'
import { formatModelPrice } from '../utils/modelPrice'
/**
 * AgentInvocationInspector
 *
 * Modal drill-down for a single captured LLM invocation. Four tabs:
 *   - Conversation:    input messages with role labels (incl. prior tool
 *                      calls + their results)
 *   - System Prompt:   effective system prompt sent this turn
 *   - Available Tools: JSON of tool schemas exactly as passed to the LLM API
 *                      (what the model COULD call — not calls made)
 *   - Response:        thinking + text + tool_uses + stop_reason + usage
 *
 * Pure-read: opens a fresh GET on mount, never re-runs the LLM call.
 * Backend surface: api/routes/agent_llm_calls.py.
 */

import { useEffect, useState } from 'react'
import { X, Loader2, AlertTriangle, Flag, MessageSquare, Brain, Copy, Check, ChevronLeft, ChevronRight, FileText, Wrench } from 'lucide-react'
import { apiFetch } from '../utils_api'
import { maskBrand, maskBrandJson } from '../utils/brand'

const TABS = [
  { id: 'messages', label: 'projectMisc.inspect.conversation', icon: MessageSquare },
  { id: 'system', label: 'projectMisc.inspect.system', icon: FileText },
  { id: 'tools', label: 'projectMisc.inspect.tools', icon: Wrench },
  { id: 'response', label: 'projectMisc.inspect.response', icon: Brain },
]

// Recursively inline embedded JSON strings. Tool outputs are captured as a
// JSON STRING nested inside the message object (sometimes doubly), and when
// serialized with ensure_ascii=True the Cyrillic became \uXXXX. Parsing each
// JSON-looking string decodes those escapes AND expands the nesting for reading.
function decodeEmbeddedJson(v, depth = 0) {
  if (depth > 6) return v
  if (typeof v === 'string') {
    const t = v.trim()
    if (t.length >= 2 && (t[0] === '{' || t[0] === '[')) {
      try { return decodeEmbeddedJson(JSON.parse(t), depth + 1) } catch { return v }
    }
    return v
  }
  if (Array.isArray(v)) return v.map(x => decodeEmbeddedJson(x, depth + 1))
  if (v && typeof v === 'object') {
    const out = {}
    for (const k of Object.keys(v)) out[k] = decodeEmbeddedJson(v[k], depth + 1)
    return out
  }
  return v
}

function JsonBlock({ value, max = 8000 }) {
  const t = useTranslation()
  if (value == null) return <span className="text-ash italic">null</span>
  let text
  try {
    const decoded = decodeEmbeddedJson(value)
    text = typeof decoded === 'string' ? decoded : JSON.stringify(decoded, null, 2)
  } catch {
    text = String(value)
  }
  const truncated = text.length > max
  const view = truncated ? `${text.slice(0, max)}\n${t('projectMisc.inspect.moreCharacters', { count: text.length - max })}` : text
  return (
    <pre className="whitespace-pre-wrap break-words text-xs font-mono bg-canvas border border-hairline rounded p-3 text-graphite max-h-[60vh] min-h-[3rem] overflow-y-auto resize-y">
      {maskBrand(view)}
    </pre>
  )
}

function RoleLabel({ role }) {
  const color = {
    system: 'bg-warning-soft text-warning border-warning-line',
    user: 'bg-info-soft text-info border-info-line',
    assistant: 'bg-violet-soft text-violet border-violet-line',
    tool: 'bg-success-soft text-success border-success-line',
  }[role] || 'bg-paper text-graphite border-hairline'
  return (
    <span className={`text-xs px-2 py-0.5 rounded border uppercase tracking-wide ${color}`}>
      {role || 'item'}
    </span>
  )
}

function MessageItem({ item, idx }) {
  if (!item || typeof item !== 'object') {
    return <JsonBlock value={item} />
  }
  const role = item.role
  const type = item.type
  const content = item.content
  const label = role || type || `item-${idx}`
  let body = content
  if (body == null) {
    const { role: _r, type: _t, content: _c, ...rest } = item
    body = rest
  }
  return (
    <div className="mb-3">
      <div className="flex items-center gap-2 mb-1">
        <RoleLabel role={label} />
        {type && role && <span className="text-xs text-ash">{type}</span>}
      </div>
      <JsonBlock value={body} />
    </div>
  )
}

function SystemPromptTab({ doc }) {
  const t = useTranslation()
  const req = doc?.request || {}
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-ash mb-2">{t('projectsUi.agentInvocationInspector.systemPrompt')}</h4>
      {req.system ? <JsonBlock value={req.system} max={20000} /> : <span className="text-ash italic text-sm">{t('projectsUi.agentInvocationInspector.noSystemMessage')}</span>}
    </div>
  )
}

function ConversationTab({ doc }) {
  const t = useTranslation()
  const { formatNumber } = useLocaleFormat()
  const req = doc?.request || {}
  const messages = Array.isArray(req.messages) ? req.messages : []
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-ash mb-1">
        {t('projectsUi.agentInvocationInspector.inputMessages')}{' '}<span className="text-ash normal-case">({formatNumber(messages.length)})</span>
      </h4>
      <div className="text-xs text-ash mb-2">
        {t('projectsUi.agentInvocationInspector.everythingSentToTheModelThisTurnIncludingToolCalls')}
      </div>
      {messages.length === 0 ? (
        <span className="text-ash italic text-sm">{t('projectsUi.agentInvocationInspector.noInputMessages')}</span>
      ) : (
        messages.map((m, i) => <MessageItem key={i} item={m} idx={i} />)
      )}
    </div>
  )
}

// Tools may be stored as a truncation placeholder when the schemas blow the
// 200KB doc cap: [{_truncated, _original_count, _original_bytes, _names?}].
// Resolve the real count + the truncated marker once, reused by the chip strip,
// the copy summary, and ToolsTab.
function toolsInfo(req) {
  const arr = Array.isArray(req?.tools) ? req.tools : null
  const trunc = arr && arr.length === 1 && arr[0] && arr[0]._truncated ? arr[0] : null
  const count = trunc ? (trunc._original_count || 0) : (arr ? arr.length : 0)
  return { arr, trunc, count }
}

// One-line disambiguation shown at the top of the Available Tools tab —
// this tab kept being read as a call log (it is the request's tool schemas).
function ToolsTabHint() {
  const t = useTranslation()
  return (
    <div className="text-xs text-ash">
      {t('projectMisc.inspect.toolsHint')}
    </div>
  )
}

function ToolsTab({ doc }) {
  const t = useTranslation()
  const { arr, trunc, count } = toolsInfo(doc?.request)
  if (!arr || arr.length === 0) {
    return <div className="text-ash italic text-sm">{t('projectsUi.agentInvocationInspector.noToolsAvailableToThisInvocation')}</div>
  }
  if (trunc) {
    const names = Array.isArray(trunc._names) ? trunc._names : []
    const kb = Math.round((trunc._original_bytes || 0) / 1024)
    return (
      <div className="space-y-3">
        <ToolsTabHint />
        <div className="text-xs text-warning">
          {t('projectMisc.inspect.available', { count })}. {t('projectMisc.inspect.truncatedTools', { size: kb })}
        </div>
        {names.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {names.map((n, i) => (
              <span key={i} className="text-xs font-mono px-1.5 py-0.5 rounded border border-hairline bg-mist text-graphite">
                {maskBrand(n)}
              </span>
            ))}
          </div>
        ) : (
          <div className="text-ash italic text-sm">{t('projectsUi.agentInvocationInspector.toolNamesUnavailableCapturePredatesTheNamesFix')}</div>
        )}
      </div>
    )
  }
  return (
    <div className="space-y-3">
      <ToolsTabHint />
      <div className="text-xs text-ash">
        {t('projectMisc.inspect.available', { count })}
      </div>
      <JsonBlock value={arr} max={50000} />
    </div>
  )
}

export function ResponseTab({ doc }) {
  const t = useTranslation()
  const resp = doc?.response || {}
  const usage = resp.usage || null
  const toolUses = Array.isArray(resp.tool_uses) ? resp.tool_uses : []
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="bg-canvas border border-hairline rounded p-2">
          <div className="text-ash">stop_reason</div>
          <div className="text-ink font-mono">{resp.stop_reason || '—'}</div>
        </div>
        <div className="bg-canvas border border-hairline rounded p-2">
          <div className="text-ash">usage</div>
          <div className="text-ink font-mono break-words">
            {usage ? maskBrandJson(usage, 0) : '—'}
          </div>
        </div>
      </div>

      {resp.error && (
        <div className="border border-danger-line bg-danger-soft rounded p-3">
          <div className="text-xs uppercase tracking-wide text-danger mb-1">error</div>
          <div className="text-sm text-danger font-mono whitespace-pre-wrap">{maskBrand(resp.error)}</div>
        </div>
      )}

      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wide text-ash mb-2">{t('projectsUi.agentInvocationInspector.thinking')}</h4>
        {resp.thinking ? <JsonBlock value={resp.thinking} max={20000} /> : <span className="text-ash italic text-sm">{t('projectsUi.agentInvocationInspector.noThinkingContent')}</span>}
      </div>

      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wide text-ash mb-2">{t('projectsUi.agentInvocationInspector.text')}</h4>
        {resp.text ? <JsonBlock value={resp.text} max={20000} /> : <span className="text-ash italic text-sm">{t('projectsUi.agentInvocationInspector.noTextContent')}</span>}
      </div>

      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wide text-ash mb-2">
          {t('projectsUi.agentInvocationInspector.toolUses')}{' '}<span className="text-ash normal-case">({toolUses.length})</span>
        </h4>
        {toolUses.length === 0 ? (
          <span className="text-ash italic text-sm">{t('projectsUi.agentInvocationInspector.noToolCalls')}</span>
        ) : (
          toolUses.map((tc, i) => (
            <div key={tc.id || i} className="mb-3">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-mono text-success">{maskBrand(tc.name) || t('projectsUi.agentInvocationInspector.unnamed')}</span>
                {tc.id && <span className="text-xs text-ash font-mono">{tc.id}</span>}
              </div>
              <JsonBlock value={tc.input} max={8000} />
            </div>
          ))
        )}
      </div>
    </div>
  )
}

function buildCopySummary(doc) {
  if (!doc) return ''
  const req = doc.request || {}
  const params = req.params || {}
  const summary = {
    agent: doc.agent_id ?? null,
    model: doc.model ?? null,
    turn_index: doc.turn_index ?? null,
    temperature: req.temperature ?? null,
    reasoning_effort: params.reasoning_effort ?? null,
    max_tokens: req.max_tokens ?? null,
    tools_available: toolsInfo(req).count,
    task_id: doc.task_id ?? null,
    call_id: doc._id ?? null,
    started_at: doc.started_at ?? null,
  }
  return JSON.stringify(summary, null, 2)
}

export default function AgentInvocationInspector({ callId, rounds = null, onClose }) {
  const t = useTranslation()
  const { locale } = useLocaleFormat()
  // currentCallId lets the user page through an agent's rounds without closing.
  const [currentCallId, setCurrentCallId] = useState(callId)
  const [doc, setDoc] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [tab, setTab] = useState('messages')
  const [flagging, setFlagging] = useState(false)
  const [copied, setCopied] = useState(false)

  // Re-sync when the modal is (re)opened for a different invocation.
  useEffect(() => { setCurrentCallId(callId) }, [callId])

  useEffect(() => {
    if (!currentCallId) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setDoc(null)
    apiFetch(`/agent-llm-calls/${currentCallId}`)
      .then(res => {
        if (!res.ok) {
          if (res.status === 404) throw new Error('capturing')
          return res.json().then(j => { throw new Error(j?.detail || `HTTP ${res.status}`) })
        }
        return res.json()
      })
      .then(d => {
        if (!cancelled) {
          setDoc(d)
          setLoading(false)
        }
      })
      .catch(e => {
        if (!cancelled) {
          setError(e.message)
          setLoading(false)
        }
      })
    return () => { cancelled = true }
  }, [currentCallId])

  // Round-nav derivations. Plain (safe before the early return); goPrev/goNext
  // live below since they're only used in JSX.
  const roundList = Array.isArray(rounds) ? rounds : []
  const roundIdx = roundList.findIndex(r => r && r.callId === currentCallId)
  const hasNav = roundList.length > 1 && roundIdx >= 0

  // Keyboard ←/→ pages rounds without leaving the modal.
  useEffect(() => {
    if (!hasNav) return
    const onKey = (e) => {
      const tag = e.target && e.target.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'ArrowLeft' && roundIdx > 0) {
        e.preventDefault()
        setCurrentCallId(roundList[roundIdx - 1].callId)
      } else if (e.key === 'ArrowRight' && roundIdx < roundList.length - 1) {
        e.preventDefault()
        setCurrentCallId(roundList[roundIdx + 1].callId)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hasNav, roundIdx, roundList])

  const handleFlag = async () => {
    if (!currentCallId || flagging) return
    setFlagging(true)
    try {
      const res = await apiFetch(`/agent-llm-calls/${currentCallId}/flag`, { method: 'POST' })
      if (res.ok) {
        setDoc(prev => prev ? { ...prev, flagged: true } : prev)
      }
    } finally {
      setFlagging(false)
    }
  }

  const handleCopySummary = async () => {
    const text = maskBrand(buildCopySummary(doc))
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard may be unavailable in non-secure contexts; silently no-op.
    }
  }

  if (!callId) return null

  const usage = doc?.response?.usage
  const truncated = !!doc?.truncated
  const flagged = !!doc?.flagged

  const goPrev = () => { if (roundIdx > 0) setCurrentCallId(roundList[roundIdx - 1].callId) }
  const goNext = () => { if (roundIdx >= 0 && roundIdx < roundList.length - 1) setCurrentCallId(roundList[roundIdx + 1].callId) }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/20 p-4"
      onClick={onClose}
    >
      <div
        className="bg-paper border border-hairline rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-hairline gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <h2 className="text-base font-semibold text-ink shrink-0">{t('projectsUi.agentInvocationInspector.invocationInspector')}</h2>
            {doc && (
              <span className="text-xs text-ash font-mono truncate min-w-0" title={maskBrand(doc.agent_id)}>
                {maskBrand(doc.agent_id)}
              </span>
            )}
            {hasNav ? (
              <span className="flex items-center gap-0.5 shrink-0">
                <button
                  onClick={goPrev}
                  disabled={roundIdx <= 0}
                  className="p-0.5 rounded hover:bg-mist-soft text-ash disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                  title={t('projectsUi.agentInvocationInspector.previousRound')}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs text-ash font-mono">
                  {t('projectMisc.inspect.turn', { turn: roundList[roundIdx]?.turnIndex ?? roundIdx })}
                  <span className="text-ash"> ({roundIdx + 1}/{roundList.length})</span>
                </span>
                <button
                  onClick={goNext}
                  disabled={roundIdx >= roundList.length - 1}
                  className="p-0.5 rounded hover:bg-mist-soft text-ash disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                  title={t('projectsUi.agentInvocationInspector.nextRound')}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </span>
            ) : (
              doc && (
                <span className="text-xs text-ash font-mono shrink-0">
                  · {t('projectMisc.inspect.turn', { turn: doc.turn_index })} ·
                </span>
              )
            )}
            {doc && (
              <span className="text-xs text-graphite font-mono shrink-0 px-1.5 py-0.5 rounded bg-mist border border-hairline" title={doc.model || t('projectMisc.inspect.unknownModel')}>
                {doc.model || t('projectMisc.inspect.unknownModel')}
              </span>
            )}
            {truncated && (
              <span className="text-xs px-1.5 py-0.5 rounded border text-warning border-warning-line bg-warning-soft shrink-0" title={t('projectsUi.agentInvocationInspector.docExceeded200kbSomeFieldsStoredAsPlaceholders')}>
                {t('projectsUi.agentInvocationInspector.truncated')}
              </span>
            )}
            {flagged && (
              <span className="text-xs px-1.5 py-0.5 rounded border text-success border-success-line bg-success-soft shrink-0" title={t('projectMisc.inspect.pinnedHint')}>
                {t('projectsUi.agentInvocationInspector.flagged')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {doc && (
              <button
                onClick={handleCopySummary}
                className="px-2 py-1 text-xs bg-paper hover:bg-mist-soft border border-hairline rounded flex items-center gap-1 text-graphite"
                title={t('projectMisc.inspect.copyHint')}
              >
                {copied ? <Check className="w-3 h-3 text-success" /> : <Copy className="w-3 h-3" />}
                {copied ? t('projects.answer.copied') : t('projectsUi.agentInvocationInspector.copySummary')}
              </button>
            )}
            {doc && !flagged && (
              <button
                onClick={handleFlag}
                disabled={flagging}
                className="px-2 py-1 text-xs bg-paper hover:bg-mist-soft border border-hairline rounded flex items-center gap-1 text-graphite disabled:opacity-50"
                title={t('projectMisc.inspect.pinHint')}
              >
                <Flag className="w-3 h-3" />{' '}{t('projectsUi.agentInvocationInspector.pinKeep')}
              </button>
            )}
            <button onClick={onClose} aria-label={t('common.close')} className="p-1 hover:bg-mist-soft rounded text-ash hover:text-ink">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Run-config strip */}
        {doc && (() => {
          const req = doc.request || {}
          const params = req.params || {}
          const toolsCount = toolsInfo(req).count
          const chips = [
            { label: t('projectMisc.inspect.requestedRoute'), value: doc.requested_route || doc.model || t('projectMisc.inspect.unknownModel') },
            { label: t('projectMisc.inspect.actualRoute'), value: doc.actual_route || t('models.priceUnknown') },
            { label: t('projectMisc.inspect.cost'), value: formatModelPrice(doc.cost_usd, { locale, unknown: t('models.priceUnknown') }) },
            { label: 'temp', value: req.temperature != null ? String(req.temperature) : t('projectMisc.inspect.default') },
            { label: t('projectMisc.inspect.reasoning'), value: params.reasoning_effort != null ? String(params.reasoning_effort) : t('projectMisc.inspect.default') },
            { label: 'max_tokens', value: req.max_tokens != null ? String(req.max_tokens) : t('projectMisc.inspect.noLimit') },
            { label: t('projectMisc.inspect.toolsCount'), value: String(toolsCount) },
          ]
          return (
            <div className="flex items-center gap-2 px-5 py-1.5 border-b border-hairline bg-canvas overflow-x-auto">
              {chips.map(c => (
                <span key={c.label} className="text-xs font-mono shrink-0 px-1.5 py-0.5 rounded border border-hairline bg-mist text-graphite">
                  <span className="text-ash">{c.label}=</span>{maskBrand(c.value)}
                </span>
              ))}
            </div>
          )
        })()}

        {/* Tabs */}
        <div className="flex border-b border-hairline px-5">
          {TABS.map(({ icon: Icon, id, label }) => {
            const active = tab === id
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs border-b-2 transition-colors ${
                  active
                    ? 'border-ink text-ink'
                    : 'border-transparent text-ash hover:text-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t(label)}
              </button>
            )
          })}
          {usage && (
            <div className="ml-auto flex items-center gap-3 text-xs text-ash py-2 font-mono">
              {typeof usage.prompt_tokens === 'number' && <span>{t('projectMisc.inspect.inputTokens', { value: usage.prompt_tokens })}</span>}
              {typeof usage.completion_tokens === 'number' && <span>{t('projectMisc.inspect.outputTokens', { value: usage.completion_tokens })}</span>}
              {typeof usage.total_tokens === 'number' && <span>{t('projectMisc.inspect.totalTokens', { value: usage.total_tokens })}</span>}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading && (
            <div className="flex items-center gap-2 text-ash text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />{' '}{t('projectsUi.agentInvocationInspector.loadingCapture')}
            </div>
          )}
          {error === 'capturing' && (
            <div className="text-ash text-sm">
              {t('projectsUi.agentInvocationInspector.capturingTheCaptureDocHasntLandedYetTheAgentRun')}
            </div>
          )}
          {error && error !== 'capturing' && (
            <div className="flex items-center gap-2 text-danger text-sm">
              <AlertTriangle className="w-4 h-4" /> {maskBrand(error)}
            </div>
          )}
          {doc && !loading && (
            <>
              {tab === 'messages' && <ConversationTab doc={doc} />}
              {tab === 'system' && <SystemPromptTab doc={doc} />}
              {tab === 'tools' && <ToolsTab doc={doc} />}
              {tab === 'response' && <ResponseTab doc={doc} />}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
