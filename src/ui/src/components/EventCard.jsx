import { useTranslation } from '../localization/useTranslation'
import { useLocaleFormat } from '../localization/useLocaleFormat'
import { useState } from 'react'
import { CheckCircle, XCircle, Clock, Loader, ChevronDown, ChevronRight, AlertTriangle, ChevronsDownUp } from 'lucide-react'
import { cleanAgentName, isFailureEvent } from '../utils/eventFacets'
import { isIncompleteReplyNotice } from '../utils/incompleteReply'
import EventPrimaryLine from './EventPrimaryLine'
import { summarizeEvent } from './chat/eventHelpers'
import { maskBrand, maskBrandJson } from '../utils/brand'
import { eventDataForDisplay } from '../utils/toolResultDisplay'

export default function EventCard({ event, index, allEvents = [], onRevertToLastUserAction }) {
  const t = useTranslation()
  const { formatDate } = useLocaleFormat()
  const [isExpanded, setIsExpanded] = useState(false)

  // Check if a phase has completed (for started events)
  const isPhaseCompleted = (eventType) => {
    if (eventType.includes('phase.') && eventType.includes('.started')) {
      const phase = eventType.split('.')[1]
      return allEvents.some(e => e.type === `phase.${phase}.completed`)
    }
    return false
  }

  const approvalOutcome = (idx, data) => {
    try {
      const approvalId = data?.approval_id || data?.approvalId || data?.id
      if (!approvalId) return null
      const tail = Array.isArray(allEvents) ? allEvents.slice(Math.max(0, idx + 1)) : []
      for (const e of tail) {
        const et = e?.type || ''
        const ed = e?.data || {}
        if (et !== 'approval_given') continue
        const eid = ed?.approval_id || ed?.approvalId || ed?.id
        if (eid !== approvalId) continue
        const isApproved = ed?.status === 'approved' || ed?.approved === true
        return isApproved ? 'approved' : 'rejected'
      }
      return null
    } catch {
      return null
    }
  }

  const isAuctionCompleted = (eventType, idx) => {
    try {
      const t = String(eventType || '')
      if (!t.includes('auction') || !t.includes('started')) return false

      const tail = Array.isArray(allEvents) ? allEvents.slice(Math.max(0, idx + 1)) : []
      if (t.includes('bid')) {
        return tail.some(e => {
          const et = String(e?.type || '')
          return et.includes('auction') && et.includes('bid') && et.includes('completed')
        })
      }
      return tail.some(e => {
        const et = String(e?.type || '')
        return et.includes('auction') && !et.includes('bid') && et.includes('completed')
      })
    } catch {
      return false
    }
  }

  const isMostRecentTaskAttempt = (() => {
    try {
      if (!Array.isArray(allEvents) || allEvents.length === 0) return true
      for (let i = allEvents.length - 1; i >= 0; i -= 1) {
        if (allEvents[i]?.type === 'task_attempt') {
          return allEvents[i] === event
        }
      }
      return false
    } catch {
      return true
    }
  })()

  const isMostRecent = (() => {
    try {
      if (!Array.isArray(allEvents) || allEvents.length === 0) return true
      return allEvents[allEvents.length - 1] === event
    } catch {
      return true
    }
  })()

  const taskAttemptOutcome = (idx, data) => {
    try {
      const taskId = data?.task_id
      if (!taskId) return null
      const tail = Array.isArray(allEvents) ? allEvents.slice(Math.max(0, idx + 1)) : []
      for (const e of tail) {
        const et = e?.type || ''
        const ed = e?.data || {}
        if (ed?.task_id !== taskId) continue
        if (et === 'task_completed') return 'completed'
        if (et === 'task_failed') return 'failed'
      }
      return null
    } catch {
      return null
    }
  }

  // Determine event status and icon
  const getEventStatus = (evt, idx) => {
    const type = evt?.type || ''
    const data = evt?.data || {}
    if (isIncompleteReplyNotice(type, data)) {
      return { icon: <AlertTriangle className="w-5 h-5" />, color: 'text-warning', bg: 'bg-warning-soft' }
    }
    // context_compaction fold markers: purple only when a fold actually happened —
    // pre_send (proactive) or overflow (reactive backstop); muted slate when merely
    // evaluated/skipped or per-turn/-tool bookkeeping, so real compaction stands out.
    if (type === 'plugin.marker') {
      const isFold = data?.hook === 'pre_send' || data?.hook === 'overflow'
      if (isFold && data?.compacted === true) {
        return { icon: <ChevronsDownUp className="w-5 h-5" />, color: 'text-violet', bg: 'bg-violet-soft' }
      }
      const dim = isFold ? 'text-ash' : 'text-ash'
      return { icon: <ChevronsDownUp className="w-5 h-5" />, color: dim, bg: 'bg-paper' }
    }
    if (type === 'project_started') {
      return { icon: <CheckCircle className="w-5 h-5" />, color: 'text-success', bg: 'bg-success-soft' }
    }
    if (type === 'approval_given') {
      const isApproved = data?.status === 'approved' || data?.approved === true
      if (isApproved) {
        return { icon: <CheckCircle className="w-5 h-5" />, color: 'text-success', bg: 'bg-success-soft' }
      }
      return { icon: <XCircle className="w-5 h-5" />, color: 'text-warning', bg: 'bg-warning-soft' }
    }
    if (type === 'approval_updated' || type.includes('requested') || type.includes('needed')) {
      const outcome = approvalOutcome(idx, data)
      if (outcome === 'approved') {
        return { icon: <CheckCircle className="w-5 h-5" />, color: 'text-success', bg: 'bg-success-soft' }
      }
      if (outcome === 'rejected') {
        return { icon: <XCircle className="w-5 h-5" />, color: 'text-warning', bg: 'bg-warning-soft' }
      }
      return { icon: <AlertTriangle className="w-5 h-5" />, color: 'text-warning', bg: 'bg-warning-soft' }
    }
    if (type === 'snapshot_created') {
      return { icon: <CheckCircle className="w-5 h-5" />, color: 'text-ash', bg: 'bg-paper' }
    }
    if (type === 'container_created') {
      return { icon: <CheckCircle className="w-5 h-5" />, color: 'text-success', bg: 'bg-success-soft' }
    }
    if (type.includes('completed') || type.includes('success') || type.includes('approved')) {
      return { icon: <CheckCircle className="w-5 h-5" />, color: 'text-success', bg: 'bg-success-soft' }
    }
    if (type.includes('failed') || type.includes('error')) {
      return { icon: <XCircle className="w-5 h-5" />, color: 'text-danger', bg: 'bg-danger-soft' }
    }
    if (type.includes('rejected')) {
      return { icon: <XCircle className="w-5 h-5" />, color: 'text-warning', bg: 'bg-warning-soft' }
    }
    if (type === 'auction_best_bid') {
      try {
        const tail = Array.isArray(allEvents) ? allEvents.slice(Math.max(0, idx + 1)) : []
        const hasAuctionCompleted = tail.some(e => String(e?.type || '') === 'auction_completed')
        if (hasAuctionCompleted) {
          return { icon: <CheckCircle className="w-5 h-5" />, color: 'text-success', bg: 'bg-success-soft' }
        }
      } catch {
      }
      return { icon: <Clock className="w-5 h-5" />, color: 'text-ash', bg: 'bg-paper' }
    }
    if (type === 'task_attempt') {
      const outcome = taskAttemptOutcome(idx, data)
      if (outcome === 'completed') {
        return { icon: <CheckCircle className="w-5 h-5" />, color: 'text-success', bg: 'bg-success-soft' }
      }
      if (outcome === 'failed') {
        return { icon: <XCircle className="w-5 h-5" />, color: 'text-danger', bg: 'bg-danger-soft' }
      }
      if (isMostRecentTaskAttempt) {
        return { icon: <Loader className="w-5 h-5 animate-spin" />, color: 'text-info', bg: 'bg-info-soft' }
      }
      return { icon: <Clock className="w-5 h-5" />, color: 'text-ash', bg: 'bg-paper' }
    }
    if (type.includes('started')) {
      // Check if this phase has completed
      if (isPhaseCompleted(type)) {
        return { icon: <CheckCircle className="w-5 h-5" />, color: 'text-success', bg: 'bg-success-soft' }
      }
      if (isAuctionCompleted(type, idx)) {
        return { icon: <CheckCircle className="w-5 h-5" />, color: 'text-success', bg: 'bg-success-soft' }
      }
      // In the Events log, avoid spinning indicators for historical "started" events.
      // Only the most recent event should ever look "active".
      if (isMostRecent) {
        return { icon: <Clock className="w-5 h-5" />, color: 'text-info', bg: 'bg-info-soft' }
      }
      return { icon: <Clock className="w-5 h-5" />, color: 'text-info', bg: 'bg-info-soft' }
    }
    return { icon: <Clock className="w-5 h-5" />, color: 'text-ash', bg: 'bg-paper' }
  }

  // Extract key information from event data
  const getEventSummary = (type, data) => {
    if (type === 'project_completed') {
      return t('projectsUi.eventSummary.projectCompleted')
    }
    if (type === 'project_failed') {
      return t('projectsUi.eventSummary.projectFailed', { error: data?.error || t('projectsUi.chatError.unknown') })
    }

    // Delegation events (AppFactory-154) — surface the reviewer/critic verdict inline
    // so the auto-critic is visible at a glance (happy path included).
    if (type === 'agent.delegation.started') {
      const child = cleanAgentName(data?.child_agent)
      const r = data?.review
      return r?.verdict
        ? t('projectsUi.eventSummary.delegateReviewed', { child, verdict: r.verdict })
        : t('projectsUi.eventSummary.delegate', { child })
    }
    if (type === 'agent.delegation.completed') {
      const child = cleanAgentName(data?.child_agent)
      const r = data?.review
      if (r?.verdict) {
        const directive = r.directive ? ' → ' + r.directive : ''
        return t('projectsUi.eventSummary.delegationReviewed', { child, verdict: r.verdict, directive })
      }
      return t('projectsUi.eventSummary.delegationComplete', { child })
    }
    if (type === 'agent.delegation.failed') {
      const child = cleanAgentName(data?.child_agent)
      const reason = data?.error || ''
      return t('projectsUi.eventSummary.delegationFailed', { child, reason: reason ? ' — ' + String(reason).slice(0, 100) : '' })
    }

    // Context-compaction plugin (AppFactory-149/288). pre_send (proactive) and overflow
    // (reactive backstop) are both fold decisions — what folded, or why it skipped; the
    // other hooks are per-turn/-tool bookkeeping, labelled as one "Compaction" family.
    if (type === 'plugin.marker') {
      const hook = data?.hook
      const turnSuffix = Number.isInteger(data?.turn) ? ` · turn ${data.turn}` : ''
      if (hook === 'pre_send' || hook === 'overflow') {
        if (data?.compacted === true) {
          const folded = Number.isInteger(data?.middle_items) ? `, folded ${data.middle_items} items` : ''
          return `Context compacted: ${data?.before_tokens} tok → summary v${data?.version}${folded}${turnSuffix}`
        }
        const before = data?.before_tokens
        const thr = data?.threshold
        const budget = (before != null && thr != null) ? `: ${before}/${thr} tok` : (before != null ? `: ${before} tok` : '')
        return `Compaction skipped (${data?.skipped || 'no-op'})${budget}${turnSuffix}`
      }
      if (hook === 'post_turn') {
        const tot = data?.usage?.total_tokens
        return `Compaction · post-turn${Number.isInteger(data?.turn) ? ` ${data.turn}` : ''}${tot != null ? ` (${tot} tok)` : ''}`
      }
      if (hook === 'tool_result') return `Compaction · tool result${data?.tool ? ` (${data.tool})` : ''}`
      if (hook === 'pre_flight') return `Compaction · pre-flight${data?.tools_count != null ? ` (${data.tools_count} tools)` : ''}`
      if (hook === 'context_render') return `Compaction · context rendered${data?.rendered_chars != null ? ` (${data.rendered_chars} chars)` : ''}`
      return `Compaction · ${hook || 'marker'}`
    }

    // Default
    return summarizeEvent({ type, data }, null, t)
  }

  // Same failure rule as Status facet / EventPrimaryLine (status:error and
  // nested result.status=failed both count).
  const hasError = (evt) => isFailureEvent(evt?.type, evt?.data)

  const status = getEventStatus(event, index)
  const summary = maskBrand(getEventSummary(event.type, event.data))
  const isError = hasError(event)

  return (
    <div className={`rounded-lg border ${isError ? 'border-danger-line' : 'border-hairline'} ${status.bg} overflow-hidden`}>
      {/* Compact Header */}
      <div 
        className="flex items-center gap-3 p-3 cursor-pointer hover:bg-mist-soft transition-colors"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        {/* Icon */}
        <div className={status.color}>
          {status.icon}
        </div>

        {/* Summary */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <EventPrimaryLine event={event} summary={summary} />
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-xs text-ash">#{index + 1}</span>
            <span className="text-xs text-ash">•</span>
            <span className="text-xs text-ash">
              {formatDate(event.timestamp, { timeStyle: 'medium' })}
            </span>
          </div>
        </div>

        {/* Expand button */}
        <button className="text-ash hover:text-ink flex-shrink-0">
          {isExpanded ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronRight className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Expanded Details */}
      {isExpanded && (
        <div className="border-t border-hairline bg-canvas p-4">
          <div className="mb-2">
            <span className="text-xs font-medium text-ash">{t('projectsUi.eventCard.eventType')}</span>
            <span className="text-xs text-graphite ml-2 font-mono">{event.type}</span>
          </div>
          
          {/* Show error prominently if present */}
          {isError && event.data?.error && (
            <div className="mb-3 p-3 bg-danger-soft border border-danger-line rounded">
              <div className="text-xs font-medium text-danger mb-1">{t('projectsUi.eventCard.error')}</div>
              <div className="text-xs text-danger font-mono">{maskBrand(event.data.error)}</div>
            </div>
          )}

          {/* Full data */}
          <div className="text-xs font-medium text-ash mb-1">{t('projectsUi.eventCard.fullData')}</div>
          <pre className="text-xs text-ash overflow-auto max-h-64 bg-mist-soft p-3 rounded">
            {maskBrandJson(eventDataForDisplay(event.data))}
          </pre>

          {/* Optional quick action: revert to previous user action */}
          {typeof onRevertToLastUserAction === 'function' && (
            <div className="mt-3">
              <button
                onClick={(e) => { e.stopPropagation(); onRevertToLastUserAction() }}
                className="bg-action hover:bg-action-hover text-action-fg text-xs px-3 py-1.5 rounded"
              >
                {t('projectsUi.eventCard.revertToPreviousUserAction')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
