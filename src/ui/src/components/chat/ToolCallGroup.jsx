import { useId, useState } from 'react'
import { ChevronDown, ChevronRight, Wrench } from 'lucide-react'
import ToolCallMessage from './ToolCallMessage'
import { toolCallState } from './toolJournalUtils'

export default function ToolCallGroup({ calls, toolJournal, projectId }) {
  const [expanded, setExpanded] = useState(false)
  const detailsId = useId()
  const last = calls.at(-1)
  if (!last) return null

  const results = toolJournal.resultByCallMsgId
  const lastResult = results.get(last.id)
  const lastState = toolCallState(lastResult)
  const errors = calls.filter(call => toolCallState(results.get(call.id)) === 'error').length
  const awaiting = calls.filter(call => toolCallState(results.get(call.id)) === 'awaiting').length
  const Chevron = expanded ? ChevronDown : ChevronRight

  return (
    <section className="min-w-0">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={detailsId}
        onClick={() => setExpanded(value => !value)}
        className="w-full flex items-start gap-3 p-3 text-left rounded-lg border border-hairline bg-paper hover:bg-mist-soft"
      >
        <Wrench aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0 text-ash" />
        <span className="flex-1 min-w-0 space-y-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
            <span>Tools</span>
            <span className="text-graphite tabular-nums">· {calls.length} {calls.length === 1 ? 'call' : 'calls'}</span>
            {errors > 0 && <span className="text-xs text-danger">{errors} {errors === 1 ? 'error' : 'errors'}</span>}
            {awaiting > 0 && <span className="text-xs text-warning">{awaiting} awaiting result</span>}
          </span>
          <span className="block text-xs text-graphite break-words">
            Last: <span className="font-mono break-all">{last.data?.name || lastResult?.data?.name || 'unknown tool'}</span>
            <span className="ml-2">{lastState === 'awaiting' ? 'awaiting result' : lastState}</span>
          </span>
          <span className="block text-xs text-ash">{expanded ? 'Collapse' : 'Expand'}</span>
        </span>
        <Chevron aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0 text-ash" />
      </button>
      <div id={detailsId} hidden={!expanded}>
        {expanded && (
          <div className="mt-2 space-y-2">
            {calls.map(call => (
              <ToolCallMessage
                key={call.id ?? call.sequence}
                call={call}
                result={results.get(call.id)}
                projectId={projectId}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
