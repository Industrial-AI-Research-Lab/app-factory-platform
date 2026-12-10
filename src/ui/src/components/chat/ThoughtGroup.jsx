import { useId, useState } from 'react'
import { Brain, ChevronDown, ChevronRight } from 'lucide-react'
import ThoughtMessage, { formatAgentName } from './ThoughtMessage'

function thoughtSeconds(message) {
  const wire = typeof message.wireElapsedMs === 'number' ? message.wireElapsedMs / 1000 : null
  if (message.buffered && wire != null) return wire
  const raw = message.thinkingTime || message.data?.thinking_time || 0
  return typeof raw === 'number' ? raw : parseFloat(raw) || 0
}

export default function ThoughtGroup({ thoughts, progress }) {
  const [expanded, setExpanded] = useState(false)
  const detailsId = useId()
  const last = thoughts.at(-1)
  if (!last) return null

  const agentName = formatAgentName(last.agentId || last.data?.agent_id) || 'Agent'
  const totalSeconds = thoughts.reduce((sum, thought) => sum + thoughtSeconds(thought), 0)
  const failures = thoughts.filter(thought => thought.finishReason).length
  const total = progress?.total > 0 ? progress.total : null
  const done = total ? Math.min(progress.done ?? 0, total) : null
  const percent = total ? Math.round((done / total) * 100) : null
  const Chevron = expanded ? ChevronDown : ChevronRight

  return (
    <section className="min-w-0">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={detailsId}
        onClick={() => setExpanded(value => !value)}
        className="w-full flex items-start gap-3 p-3 text-left rounded-lg border border-violet-line bg-violet-soft hover:border-violet"
      >
        <Brain aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0 text-violet" />
        <span className="flex-1 min-w-0 space-y-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-violet">
            <span className="font-medium">{agentName}</span>
            <span className="tabular-nums">· {thoughts.length} {thoughts.length === 1 ? 'thought' : 'thoughts'}</span>
            <span className="tabular-nums">· {totalSeconds.toFixed(1)}s total</span>
            {failures > 0 && <span className="text-xs text-warning">{failures} interrupted</span>}
          </span>
          {total != null && (
            <span className="block">
              <span
                role="progressbar"
                aria-label={`${progress.label || agentName}: ${done} of ${total}`}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={done}
                className="block h-1.5 w-full rounded-full bg-mist overflow-hidden"
              >
                <span className="block h-full bg-node-map" style={{ width: `${percent}%` }} />
              </span>
              <span className="block mt-1 text-xs text-node-map tabular-nums">
                {progress.label || agentName}: {done} of {total}{progress.running ? '' : ` · ${progress.status}`}
              </span>
            </span>
          )}
          <span className="block text-xs text-ash">
            Last: thought for <span className="font-mono">[{thoughtSeconds(last).toFixed(1)}s]</span>
            <span className="ml-2">{expanded ? 'Collapse' : 'Expand'}</span>
          </span>
        </span>
        <Chevron aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0 text-violet" />
      </button>
      <div id={detailsId} hidden={!expanded}>
        {expanded && (
          <div className="mt-2 space-y-1">
            {thoughts.map(thought => (
              <ThoughtMessage key={thought.id ?? thought.sequence} message={thought} />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
