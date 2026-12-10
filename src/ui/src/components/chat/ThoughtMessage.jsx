import { useTranslation } from '../../localization/useTranslation'
/**
 * ThoughtMessage Component
 * 
 * Displays a completed thought block in the chat UI.
 * Expandable to show full thinking content.
 */
import { useState } from 'react'
import { Brain, ChevronDown, ChevronRight, Gavel, Clock, Coins, Search } from 'lucide-react'
import AgentInvocationInspector from '../AgentInvocationInspector'
import { maskBrand } from '../../utils/brand'

export function formatAgentName(agentId) {
  if (!agentId) return null
  // Convert agent_id like "requirements_gatherer_001@abc123" to "Requirements Gatherer"
  const base = agentId.split('@')[0].replace(/_\d+$/, '')
  return maskBrand(base.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '))
}

function formatTime(date) {
  if (!date) return null
  const d = date instanceof Date ? date : new Date(date)
  if (isNaN(d.getTime())) return null
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function formatUsage(usage) {
  if (!usage) return null
  const tokens = usage.total_tokens || (usage.prompt_tokens || 0) + (usage.completion_tokens || 0)
  if (!tokens) return null
  const cost = usage.cost
  if (cost !== undefined && cost !== null) {
    return `${tokens.toLocaleString()} tokens ($${cost.toFixed(4)})`
  }
  return `${tokens.toLocaleString()} tokens`
}

export default function ThoughtMessage({ message }) {
  const t = useTranslation()
  const [isExpanded, setIsExpanded] = useState(false)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const capture = message._capture || null

  const rawTime = message.thinkingTime || message.data?.thinking_time || 0
  const thinkingTime = typeof rawTime === 'number' ? rawTime.toFixed(1) : rawTime
  const content = message.content || message.data?.content || ''
  const round = message.round || message.data?.round || 1
  const agentId = message.agentId || message.data?.agent_id || null
  const agentName = formatAgentName(agentId)
  const phase = message.phase || message.data?.phase || null
  const usage = message.usage || message.data?.usage || null
  const finishedAt = message.finishedAt || message.data?.finished_at || null
  // Only present for non-natural finishes — "auction timed out" / "cancelled" / "error".
  // Stamped onto the thought by ChatInterface.extractCompletedThoughts when a
  // matching agent.validation.timeout / agent.streaming.terminated event was
  // observed within the time window.
  const finishReason = message.finishReason || null

  // Buffered = provider sent the full response in one SSE chunk after a real
  // wire delay. thinking_time collapses to ~0 in that case, so we display
  // wireElapsedMs (backend STREAM.start→end interval) instead — the only
  // honest "how long did the model actually work" measure we have.
  const buffered = !!message.buffered
  const wireElapsedMs = typeof message.wireElapsedMs === 'number' ? message.wireElapsedMs : null
  const wireElapsedS = wireElapsedMs != null ? (wireElapsedMs / 1000).toFixed(1) : null

  const isBidding = phase === 'bidding' || phase === 'auction'

  const timeLabel = (() => {
    const parts = []
    if (agentName) parts.push(agentName)
    if (buffered && wireElapsedS) {
      parts.push(`thought for [${wireElapsedS}s]`)
    } else if (rawTime > 0) {
      parts.push(`thought for [${thinkingTime}s]`)
    } else {
      parts.push('thought')
    }
    return parts.join(' ')
  })()
  
  const finishedTimeStr = formatTime(finishedAt)
  const usageStr = formatUsage(usage)
  
  // Different styling for bidding vs actual work
  const containerClass = isBidding
    ? "inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-paper border border-hairline cursor-pointer hover:bg-mist-soft transition-colors"
    : "inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-violet-soft border border-violet-line cursor-pointer hover:bg-violet-soft transition-colors"
  
  const textClass = isBidding ? "text-xs text-ash" : "text-sm font-medium text-violet"
  const iconClass = isBidding ? "text-ash" : "text-violet"
  const IconComponent = isBidding ? Gavel : Brain
  
  return (
    <div className={`flex gap-4 ${isBidding ? 'my-1' : 'my-3'}`}>
      <div className={`flex-shrink-0 w-10 h-10 rounded-full ${isBidding ? 'bg-paper' : 'bg-violet-soft'} flex items-center justify-center`}>
        <IconComponent className={`w-5 h-5 ${iconClass}`} />
      </div>
      
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <div 
            className={containerClass}
            onClick={() => setIsExpanded(!isExpanded)}
          >
            {isBidding && <span className="text-xs text-ash">{t('projectsUi.thoughtMessage.bid')}</span>}
            <span className={textClass}>
              {timeLabel}
            </span>
            {round > 1 && (
              <span className="text-xs text-ash">
                {t('projectsUi.eventSummary.roundContext', { round })}
              </span>
            )}
            {finishReason && (
              <span
                className={`text-xs px-1.5 py-0.5 rounded border ${
                  finishReason === 'error'
                    ? 'text-danger border-danger-line bg-danger-soft'
                    : 'text-warning border-warning-line bg-warning-soft'
                }`}
                title={`Stream did not complete naturally: ${finishReason}`}
              >
                {finishReason}
              </span>
            )}
            {buffered && !finishReason && (
              <span
                className="text-xs px-1.5 py-0.5 rounded border text-warning border-warning-line bg-warning-soft"
                title={`Provider sent the full response in one SSE chunk (wire elapsed ${wireElapsedS}s). Real token-by-token streaming wasn't available on this endpoint.`}
              >
                {t('projectsUi.thoughtMessage.buffered')}
              </span>
            )}
            <button className={`${iconClass} hover:opacity-80 ml-1`}>
              {isExpanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
            </button>
          </div>
          {capture?.callId && (
            <button
              onClick={(e) => { e.stopPropagation(); setInspectorOpen(true) }}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-hairline text-graphite hover:bg-mist-soft hover:text-ink"
              title={t('projectsUi.thoughtMessage.openInspectorSeeEffectivePromptToolsAndRawResponse')}
            >
              <Search className="w-3 h-3" />{' '}{t('projectsUi.assistantMessage.inspector')}
            </button>
          )}
          
          {/* Metadata: timestamp, usage */}
          <div className="flex items-center gap-3 text-xs text-ash">
            {finishedTimeStr && (
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {finishedTimeStr}
              </span>
            )}
            {usageStr && (
              <span className="flex items-center gap-1">
                <Coins className="w-3 h-3" />
                {usageStr}
              </span>
            )}
          </div>
        </div>
        
        {isExpanded && content && (
          <div className={`mt-2 p-4 rounded-lg ${isBidding ? 'bg-canvas border-hairline' : 'bg-canvas border-violet-line'} border`}>
            <div className="text-sm text-graphite whitespace-pre-wrap font-mono max-h-96 overflow-y-auto">
              {maskBrand(content)}
            </div>
          </div>
        )}
      </div>
      {inspectorOpen && capture?.callId && (
        <AgentInvocationInspector callId={capture.callId} onClose={() => setInspectorOpen(false)} />
      )}
    </div>
  )
}
