import { useState, useRef, useEffect, useMemo } from 'react'
import { Activity, Loader } from 'lucide-react'
import { apiFetch, readApiError } from '../utils_api'
import { notify } from '../utils_notify'
import ConfirmDialog from './ConfirmDialog'
import { LiveActivity, AttachmentComposer } from './chat'
import ChatMessageList from './chat/ChatMessageList'
import { buildToolJournalIndex } from './chat/toolJournalUtils'
import { allMapProgress } from '../utils/mapProgress'
import { useMessages } from '../hooks/useMessages'
import { useAgentInvocations, resolveCaptureForThought, resolveCapturesForAgent } from '../hooks/useAgentInvocations'
import {
  canSendChatPayload,
  chatMessageRequest,
} from '../utils/attachmentFiles'
import { saveRevertDraft, takeRevertDraft } from '../utils/revertEffects'
import { insertGeneratedFileCards, mergeMessagesAndThoughts } from '../utils/chatGeneratedFiles'
import { revertFilesNotice } from '../utils/sandboxFiles'
import { useTranslation } from '../localization/useTranslation'

// The list follows new messages while the reader is this close to its bottom.
const NEAR_BOTTOM_PX = 120

/**
 * Extract completed thoughts from events for injection into chat
 * Uses backend timestamp from event data for accurate ordering
 */
function extractCompletedThoughts(events) {
  if (!events?.length) return []

  // Build a map of usage by agent_id + round for Responses API events
  const usageMap = new Map()
  events.filter(e => e?.type === 'agent.streaming.usage').forEach(e => {
    const key = `${e.data?.agent_id || 'unknown'}-${e.data?.round || 1}`
    usageMap.set(key, e.data?.usage)
  })

  // Termination signals: collect timeouts (from auction) and stream-terminated
  // events (from base.py streaming wrapper). We'll match each thought against
  // the latest termination event for its agent that fell within ±15s of the
  // thought's end. 15s is a generous window covering: (a) the natural gap
  // between thinking.done and the post-thinking output emission, and (b) the
  // orphan-stream case where the auction times out at 10s but the inner LLM
  // call drags on a few extra seconds before its thinking.done finally fires.
  const eventTimeMs = (e) => {
    const ts = e?.data?.timestamp
    if (typeof ts === 'string') {
      const head = ts.split('-')[0]
      const f = parseFloat(head)
      if (Number.isFinite(f)) return f * 1000
    }
    if (e?.timestamp instanceof Date) return e.timestamp.getTime()
    if (e?.timestamp) return new Date(e.timestamp).getTime()
    return 0
  }
  const terminations = events
    .filter(e => e?.type === 'agent.validation.timeout' || e?.type === 'agent.streaming.terminated')
    .map(e => ({
      agentId: e.data?.agent_id,
      reason: e.type === 'agent.validation.timeout'
        ? 'auction timed out'
        : (e.data?.reason || 'cancelled'),
      timeMs: eventTimeMs(e),
    }))

  // Wire elapsed signals: pair each thinking.done with the agent's nearest
  // stream.closed (natural) or stream.terminated (exception) within ±15s.
  // `elapsed` is the backend STREAM.start→STREAM.end interval in seconds and
  // is the only honest "how long did the model actually work" measure when
  // the provider buffered the response into a single SSE chunk (thinking_time
  // collapses to ~0 in that case).
  const closures = events
    .filter(e => e?.type === 'agent.streaming.closed' || e?.type === 'agent.streaming.terminated')
    .map(e => ({
      agentId: e.data?.agent_id,
      elapsedS: typeof e.data?.elapsed === 'number' ? e.data.elapsed : null,
      timeMs: eventTimeMs(e),
    }))

  // Walk events in order to attach a deltaCount to each thinking.done — the
  // count of thinking.delta events that preceded it for the same agent since
  // its previous thinking.done. deltaCount===1 with a non-trivial wire elapsed
  // is the signature of a provider-buffered response: the model worked for N
  // seconds and then dumped the full result in one chunk.
  const deltaCountByDoneIdx = new Map()
  {
    const runningByAgent = new Map()
    let doneIdx = 0
    for (const e of events) {
      const t = e?.type
      const aid = e?.data?.agent_id
      if (!aid) continue
      if (t === 'agent.streaming.thinking.delta') {
        runningByAgent.set(aid, (runningByAgent.get(aid) || 0) + 1)
      } else if (t === 'agent.streaming.thinking.done') {
        deltaCountByDoneIdx.set(doneIdx, runningByAgent.get(aid) || 0)
        runningByAgent.set(aid, 0)
        doneIdx += 1
      }
    }
  }

  // Drop thinking.done only for the same streaming attempt as round.retry
  // (same `round`, after task_attempt). Never erase prior-round / bidding thoughts
  // when the failed attempt died before its own thinking.done (AppFactory-316).
  const suppressedDoneIdx = new Set()
  {
    const lastDoneByAgent = new Map()
    let doneIdx = 0
    for (const e of events) {
      const t = e?.type
      const aid = e?.data?.agent_id
      if (!aid) continue
      if (t === 'task_attempt') {
        lastDoneByAgent.delete(aid)
      } else if (t === 'agent.streaming.thinking.done') {
        lastDoneByAgent.set(aid, {
          idx: doneIdx,
          round: e.data?.round ?? null,
        })
        doneIdx += 1
      } else if (t === 'agent.streaming.round.retry') {
        const prev = lastDoneByAgent.get(aid)
        if (prev == null) continue
        const retryRound = e.data?.round ?? null
        if (prev.round != null && retryRound != null) {
          if (Number(prev.round) === Number(retryRound)) {
            suppressedDoneIdx.add(prev.idx)
            lastDoneByAgent.delete(aid)
          }
        } else if (prev.round == null && retryRound == null) {
          suppressedDoneIdx.add(prev.idx)
          lastDoneByAgent.delete(aid)
        }
      }
    }
  }

  return events
    .filter(e => e?.type === 'agent.streaming.thinking.done')
    .map((e, idx) => {
      if (suppressedDoneIdx.has(idx)) return null
      // Use the backend timestamp from data, fallback to event timestamp
      const backendTs = e.data?.timestamp
      const eventTs = e.timestamp
      const thinkingTime = e.data?.thinking_time || 0
      
      // Parse backend timestamp (format: "1234567890.123-456" -> use the float part)
      let endTs = null
      if (backendTs && typeof backendTs === 'string') {
        const floatPart = backendTs.split('-')[0]
        if (floatPart) {
          endTs = new Date(parseFloat(floatPart) * 1000)
        }
      }
      if (!endTs || isNaN(endTs.getTime())) {
        endTs = eventTs instanceof Date ? eventTs : new Date(eventTs || Date.now())
      }
      
      // Calculate START time by subtracting thinking duration - this fixes ordering
      // so thoughts appear BEFORE the messages that come after them
      const startTs = new Date(endTs.getTime() - (thinkingTime * 1000))
      
      // Get usage from event data or from separate usage event (Responses API)
      const agentId = e.data?.agent_id || null
      const round = e.data?.round || 1
      const usageKey = `${agentId || 'unknown'}-${round}`
      const usage = e.data?.usage || usageMap.get(usageKey) || null
      
      // Find the latest termination event for this agent within ±15s of end.
      // Picking "latest" handles the case where multiple thoughts overlap — we
      // want the one that fired closest to (and after) this thought's end.
      let finishReason = null
      const endMs = endTs.getTime()
      let bestDelta = Infinity
      for (const t of terminations) {
        if (!t.agentId || t.agentId !== agentId) continue
        const delta = Math.abs(t.timeMs - endMs)
        if (delta > 15000) continue
        if (delta < bestDelta) {
          bestDelta = delta
          finishReason = t.reason
        }
      }

      // Find the matching closure (natural or terminated) — closest in time.
      let wireElapsedMs = null
      let bestClosureDelta = Infinity
      for (const c of closures) {
        if (!c.agentId || c.agentId !== agentId) continue
        if (c.elapsedS == null) continue
        const delta = Math.abs(c.timeMs - endMs)
        if (delta > 15000) continue
        if (delta < bestClosureDelta) {
          bestClosureDelta = delta
          wireElapsedMs = Math.round(c.elapsedS * 1000)
        }
      }

      // Buffered: only one delta arrived for this thought AND the wire took
      // long enough (>2s) that "one chunk" was clearly a provider choice, not
      // just a tiny response that fit in one packet. 2s threshold keeps fast
      // legitimate responses from being mis-flagged.
      const deltaCount = deltaCountByDoneIdx.get(idx) || 0
      const buffered = deltaCount === 1 && wireElapsedMs != null && wireElapsedMs >= 2000

      return {
        id: `thought-${backendTs || idx}`,
        type: 'thought',
        content: e.data?.content || '',
        thinkingTime: thinkingTime,
        agentId: agentId,
        workflowNodeId: e.data?.workflow_node_id || null,
        phase: e.data?.phase || null,
        usage: usage,
        round: round,
        timestamp: startTs,  // Use START time for ordering
        finishedAt: endTs,   // Keep end time for display
        created_at: startTs.toISOString(),
        finishReason: finishReason,
        deltaCount: deltaCount,
        wireElapsedMs: wireElapsedMs,
        buffered: buffered,
        // Store original index for stable ordering within same second
        _eventIdx: idx,
      }
    })
    .filter(Boolean)
    // Dedup defense: two thinking.done events were observed in MongoDB for the
    // same (agent, round, content) on project 9636d4d7 — visible as side-by-
    // side duplicate "Human Expert thought" blocks where the first carried the
    // buffered label (thinking_time≈7.1s) and the second was [0.0s]. Root
    // cause is suspected in the LLM client streaming layer (two emission sites
    // both firing); a backend fix needs separate investigation. Until then,
    // collapse here using (agentId|round|first-128-chars-of-content) as the
    // key. The first occurrence wins — that's the one with real metrics.
    .reduce((acc, t) => {
      const key = `${t.agentId || '_'}|${t.round || 0}|${(t.content || '').slice(0, 128)}`
      if (!acc._seen) acc._seen = new Set()
      if (acc._seen.has(key)) {
        try {
          console.debug('[extractCompletedThoughts] dedup', { key, agentId: t.agentId, round: t.round, thinkingTime: t.thinkingTime })
        } catch {}
        return acc
      }
      acc._seen.add(key)
      acc.list.push(t)
      return acc
    }, { list: [], _seen: null }).list
}

/**
 * ChatInterface - Unified Message System
 * 
 * All interactions are messages in a single ordered stream.
 * No complex reconstruction logic - just render messages by type.
 */
export default function ChatInterface({ 
  projectId, 
  project,
  onApprove, 
  onReject,
  isReverting = false,
  isExecuting = false,
  recentEvents = [],
  allEvents = [],
  prefillInput = '',
  messageResetNonce = 0,
  diagOpen = false,
  onToggleDiag,
  feed,
  reveal,
}) {
  const [input, setInput] = useState(prefillInput || '')
  const [selectedFiles, setSelectedFiles] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [reqAnswers, setReqAnswers] = useState({})
  const t = useTranslation()
  const [confirmState, setConfirmState] = useState({ open: false, title: '', message: '', confirmLabel: 'common.confirm', variant: 'danger', onConfirm: null })
  const scrollContainerRef = useRef(null)
  const [autoScrollEnabled, setAutoScrollEnabled] = useState(true)

  // Unified message system - single source of truth.
  // Pass the active run id so REST and SSE both scope to the current run on
  // fork/multi-run projects; otherwise useMessages would fetch project-wide
  // messages and the UI would mix runs (e.g. after RunsPanel.activateRun
  // swaps the active run, the chat would still show the previous run's
  // chat until reload). `current_run_id` is the storage-of-truth field from
  // /projects/{id}; `run_id` is the in-memory mirror set by activate_run.
  const activeRunId = project?.current_run_id || project?.run_id
  // A page that also shows the answer owns the feed; a null project id keeps this hook's fetch and stream off.
  const ownFeed = useMessages(feed ? null : projectId, {
    runId: activeRunId,
    enableSSE: true,
    resetNonce: messageResetNonce,
  })
  const { messages, files, pendingApproval, refetch } = feed || ownFeed

  // Index captured LLM invocations so each thought can offer the Inspector
  // drill-down (see AgentInvocationInspector.jsx).
  const invocations = useAgentInvocations(allEvents)
  const mapProgress = useMemo(() => allMapProgress(allEvents), [allEvents])

  // Extract completed thoughts from ALL events (not just recent 50)
  const completedThoughts = useMemo(() => {
    const thoughts = extractCompletedThoughts(allEvents)
    return thoughts.map(t => {
      const cap = resolveCaptureForThought(invocations, t.agentId, t.round)
      return cap ? { ...t, _capture: cap } : t
    })
  }, [allEvents, invocations])

  // Attach captured LLM invocations to each agent's text output so AssistantMessage
  // can offer the Inspector. Agents that stream text without any thinking block
  // (e.g. low reasoning_effort) have no thought bubble to host the Inspector, so
  // without this their invocations are unreachable from the chat.
  const messagesWithCaptures = useMemo(() => {
    if (!Array.isArray(messages)) return messages
    return messages.map(m => {
      if (m?.type !== 'assistant') return m
      const agentId = m.data?.agent_id
      if (!agentId) return m
      const caps = resolveCapturesForAgent(invocations, agentId)
      return caps.length ? { ...m, _captures: caps } : m
    })
  }, [messages, invocations])

  // Insert file cards before merging thoughts: insertGeneratedFileCards orders
  // by sequence, which thoughts don't have.
  const allMessages = useMemo(() => {
    const withFiles = insertGeneratedFileCards(messagesWithCaptures, files)
    return mergeMessagesAndThoughts(withFiles, completedThoughts)
  }, [messagesWithCaptures, completedThoughts, files])

  // Pair journal records across the whole stream (a result renders inside
  // its call's card; a call with no result shows as awaiting)
  const toolJournal = useMemo(() => buildToolJournalIndex(allMessages), [allMessages])

  // Update input when prefillInput changes
  useEffect(() => {
    if (prefillInput) setInput(prefillInput)
  }, [prefillInput])

  // Deciding resumes the run, so the list follows it again.
  const decide = (handler) => (...args) => {
    setAutoScrollEnabled(true)
    return handler?.(...args)
  }

  // Scroll to bottom on new messages
  // scrollIntoView would also scroll the page around the chat, pushing the project header out of sight.
  const scrollToBottom = (behavior = 'smooth') => {
    const list = scrollContainerRef.current
    list?.scrollTo({ top: list.scrollHeight, behavior })
  }
  useEffect(() => {
    if (autoScrollEnabled) scrollToBottom('smooth')
  }, [allMessages, autoScrollEnabled])

  useEffect(() => {
    const list = scrollContainerRef.current
    const target = reveal?.messageId && list?.querySelector(`[data-message-id="${CSS.escape(reveal.messageId)}"]`)
    if (!target) return
    list.scrollTo({ top: target.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop - 24 })
    // A card already at the bottom moves nothing and fires no scroll event, so set following from where the list now is.
    setAutoScrollEnabled(list.scrollHeight - list.scrollTop - list.clientHeight <= NEAR_BOTTOM_PX)
    target.focus({ preventScroll: true })
  }, [reveal])

  useEffect(() => {
    const el = scrollContainerRef.current
    if (!el) return

    const handleScroll = () => {
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
      setAutoScrollEnabled(distanceFromBottom <= NEAR_BOTTOM_PX)
    }

    handleScroll()
    el.addEventListener('scroll', handleScroll, { passive: true })
    return () => el.removeEventListener('scroll', handleScroll)
  }, [projectId])

  // Computed status
  const status = (project?.status || '').toLowerCase()
  const nonExecStatuses = new Set(['', 'initialized', 'cancelled', 'failed', 'completed'])
  const effectiveExecuting = !!(isExecuting && !pendingApproval && !nonExecStatuses.has(status))

  // Note: do NOT add an "awaitingUserReply" heuristic here based on
  // questions_generated / clarifying questions in the latest assistant
  // message. The requirements workflow runs human_expert
  // with agent_selection="direct" immediately after requirements_gatherer
  // emits its questions card — backend.log shows the transition in 1ms
  // (18:49:36.440 STREAM.end gatherer → 18:49:36.441 STREAM.start
  // human_expert). There is no inline user-reply pathway in this phase.
  // The only legitimate user gate is approval_requested, surfaced via
  // pendingApproval. Any "awaiting reply" inferred from message content is
  // structurally wrong and will mis-label the LLM-warmup window between
  // agents.

  // Handle revert to a user message
  const handleRevert = (message) => {
    if (message.type !== 'user') {
      notify({ title: t('chat.cannotRevert'), message: t('chat.onlyUserMessages'), variant: 'info', ttl: 4000 })
      return
    }
    
    setConfirmState({
      open: true,
      title: 'chat.revertTitle',
      message: 'chat.revertDescription',
      confirmLabel: 'chat.revert',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmState(s => ({ ...s, open: false }))
        try {
          // Use message sequence directly (unified message system)
          const sequence = message.sequence
          
          if (!sequence) {
            notify({ title: t('chat.revertFailed'), message: t('chat.missingSequence'), variant: 'error', ttl: 5000 })
            return
          }
          
          notify({ title: t('chat.reverting'), message: t('chat.restoring'), variant: 'info', ttl: 3000 })

          saveRevertDraft(projectId, message.content)
          const resp = await apiFetch(`/projects/${projectId}/revert`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ target: { type: 'message_sequence', sequence }, resume: false })
          })
          // Dropped once the server answers, not in catch: a reload aborts this request, and the abort may still run catch.
          takeRevertDraft(projectId)

          if (!resp.ok) {
            notify({ titleKey: 'chat.revertFailed', error: await readApiError(resp), variant: 'error', ttl: 7000 })
          } else {
            notify({ title: t('chat.reverted'), message: t('chat.checkpointApplied'), variant: 'success', ttl: 2500 })
            setInput(message.content || '')
            refetch()
          }
        } catch (e) {
          notify({ titleKey: 'chat.revertError', error: e, variant: 'error', ttl: 6000 })
        }
      }
    })
  }

  // Send message - unified handler for all user input
  const handleSend = async () => {
    const text = input.trim()
    const hasFiles = selectedFiles.length > 0
    if (!canSendChatPayload(text, selectedFiles) || isLoading) return

    setIsLoading(true)
    setInput('')
    setAutoScrollEnabled(true)
    scrollToBottom('auto')
    
    try {
      const { path, init } = chatMessageRequest(projectId, activeRunId, text, selectedFiles)
      const resp = await apiFetch(path, init)

      if (!resp.ok) throw await readApiError(resp)

      // Ensure message appears even if SSE is delayed/disconnected
      await refetch()
      setAutoScrollEnabled(true)
      scrollToBottom('smooth')

      if (hasFiles) {
        setSelectedFiles([])
      }
    } catch (error) {
      console.error('Failed to send message:', error)
      setInput(text)
      notify({ titleKey: 'chat.sendFailed', error, variant: 'error', ttl: 6000 })
    } finally {
      setIsLoading(false)
    }
  }

  // Interrupt execution and send
  const handleInterruptSend = () => {
    const trimmed = input.trim()
    if (!canSendChatPayload(trimmed, selectedFiles) || isLoading) return
    
    setConfirmState({
      open: true,
      title: 'chat.interruptTitle',
      message: 'chat.interruptDescription',
      confirmLabel: 'chat.interrupt',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmState(s => ({ ...s, open: false }))
        try {
          const resp = await apiFetch(`/projects/${projectId}/stop-and-revert-latest`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason: 'Stop & revert from chat' })
          })
          if (!resp.ok) {
            notify({ titleKey: 'chat.interruptFailed', error: await readApiError(resp), variant: 'error', ttl: 7000 })
            return
          }
          const notice = revertFilesNotice(await resp.json().catch(() => null))
          if (notice) notify(notice)
          await handleSend()
        } catch (err) {
          notify({ titleKey: 'chat.interruptFailed', error: err, variant: 'error', ttl: 7000 })
        }
      }
    })
  }

  return (
    <div className="relative flex flex-col h-full">
      {isReverting && (
        <div className="absolute inset-0 z-20 bg-mist-soft backdrop-blur-sm flex items-center justify-center">
          <div className="flex items-center gap-3 text-ink text-sm bg-paper border border-hairline rounded px-3 py-2">
            <Loader className="w-4 h-4 animate-spin text-info" />
            {t('chat.revertingProject')}
          </div>
        </div>
      )}

      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
          <ChatMessageList
            key={JSON.stringify([projectId, activeRunId, messageResetNonce])}
            messages={allMessages}
            onApprove={decide(onApprove)}
            onReject={decide(onReject)}
            projectId={projectId}
            reqAnswers={reqAnswers}
            setReqAnswers={setReqAnswers}
            onRevert={handleRevert}
            refetchMessages={refetch}
            toolJournal={toolJournal}
            mapProgress={mapProgress}
          />
          
          {/* Concurrency / buffered-stream detection moved to DiagnosticDrawer
              (rendered at the page level in ExecutionMonitor). No in-chat banner
              so the chat surface stays clean; the drawer's edge handle pulses
              when an incident is detected. */}

          {/* Live activity - inline with chat messages */}
          <LiveActivity project={project} recentEvents={recentEvents} pendingApproval={pendingApproval} isExecuting={isExecuting} isReverting={isReverting} isLoading={isLoading} />
          
        </div>
      </div>

      <div className="border-t border-hairline pt-6 px-4">
        <div className="max-w-4xl mx-auto">
          <AttachmentComposer
            value={input}
            onChange={setInput}
            files={selectedFiles}
            onFilesChange={setSelectedFiles}
            onSubmit={effectiveExecuting ? handleInterruptSend : handleSend}
            placeholder={t('chat.placeholder')}
            disabled={isLoading || isReverting}
            loading={isLoading}
            submitDisabled={(!input.trim() && selectedFiles.length === 0) || isLoading}
            submitMode={effectiveExecuting ? 'interrupt' : 'send'}
            footer={
              <div className="my-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-ash">
                <span>{t('chat.shortcuts')}</span>
                {onToggleDiag && (
                  <>
                    <button
                      type="button"
                      onClick={onToggleDiag}
                      title={t('chat.diagnosticHint')}
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs transition-colors ${diagOpen ? 'border-ink bg-mist text-ink' : 'border-hairline hover:border-ink/20 text-ash hover:text-ink'}`}
                    >
                      <Activity className="w-3 h-3" />
                      <span>{t(diagOpen ? 'chat.hideDiagnostics' : 'chat.showDiagnostics')}</span>
                      <span className="text-ash">Ctrl+I</span>
                    </button>
                  </>
                )}
              </div>
            }
          />
        </div>
      </div>

      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title ? t(confirmState.title) : ''}
        message={confirmState.message ? t(confirmState.message) : ''}
        confirmLabel={t(confirmState.confirmLabel)}
        cancelLabel={t('common.cancel')}
        variant={confirmState.variant}
        onConfirm={confirmState.onConfirm}
        onClose={() => setConfirmState(s => ({ ...s, open: false }))}
      />
    </div>
  )
}
