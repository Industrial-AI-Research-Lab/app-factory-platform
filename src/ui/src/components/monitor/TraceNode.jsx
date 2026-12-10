import { Handle, Position } from '@xyflow/react'
import { Activity, AlertTriangle, Bot, CheckCircle2, ClipboardCheck, GitBranch, Inbox, Send, Wrench } from 'lucide-react'
import { formatInvocation, invocationCountBadges, invocationParts } from './traceViewModel'
import { useTranslation } from '../../localization/useTranslation'
import { paletteCss } from '../../theme/palette'

const ICONS = {
  blue: Bot,
  emerald: CheckCircle2,
  violet: GitBranch,
  amber: Wrench,
  sky: ClipboardCheck,
  orange: ClipboardCheck,
  rose: AlertTriangle,
  slate: Inbox,
}

const STATUS_CLASSES = {
  completed: 'bg-success-soft text-success border-success-line',
  running: 'bg-info-soft text-info border-info-line',
  failed: 'bg-danger-soft text-danger border-danger-line',
  requested: 'bg-warning-soft text-warning border-warning-line',
}

export default function TraceNode({ data }) {
  const t = useTranslation()
  const Icon = ['result', 'output'].includes(data.trace.type) ? Send : (ICONS[data.palette] || Activity)
  const [primary, action] = invocationParts(data.trace, t)
  const countBadges = invocationCountBadges(data.counts, t)
  const color = paletteCss[`trace-${data.palette}`]
  const backgroundColor = paletteCss[`trace-${data.palette}-fill`]
  return <div aria-label={formatInvocation(data.trace, t)} style={{ color, backgroundColor, borderColor: color }} className={`min-w-[188px] max-w-[250px] rounded-lg border ${data.active ? 'ring-2 ring-info ring-offset-2 ring-offset-paper' : ''} ${data.searchActive ? 'ring-4 ring-info ring-offset-2 ring-offset-paper' : ''} ${data.searchMatch && !data.searchActive ? 'ring-2 ring-info ring-offset-1 ring-offset-paper' : ''}`}>
    <Handle id="tree-target" type="target" position={Position.Top} className="!bg-ash !border-hairline" />
    <Handle id="return-target" type="target" position={Position.Right} style={{ top: '28%' }} className="!bg-violet !border-hairline" />
    <div className="flex gap-2 p-2.5">
      <span className="mt-0.5 h-7 w-1 shrink-0 rounded-full bg-current" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-1.5">
          <Icon className="h-4 w-4 shrink-0 opacity-90" />
          <span className="truncate text-xs font-semibold" title={primary}>{primary}</span>
        </div>
        {action && <div className="mt-1 truncate font-mono text-xs" title={action}>{action}</div>}
        {countBadges.length > 0 && <div className="mt-1.5 flex gap-1 text-xs font-medium">
          {countBadges.map(badge => <span key={badge.kind} className={badge.kind === 'llm'
            ? 'rounded border border-info-line bg-info-soft px-1.5 py-0.5 text-info'
            : 'rounded border border-warning-line bg-warning-soft px-1.5 py-0.5 text-warning'}>{badge.label}</span>)}
        </div>}
        {data.status && data.status !== 'unknown' && <span className={`mt-2 inline-flex rounded border px-1.5 py-0.5 text-xs font-medium ${STATUS_CLASSES[data.status] || ''}`}>{t(`projects.status.${data.status}`, { defaultValue: data.status })}</span>}
      </div>
    </div>
    <Handle id="tree-source" type="source" position={Position.Bottom} className="!bg-ash !border-hairline" />
    <Handle id="return-source" type="source" position={Position.Right} style={{ top: '72%' }} className="!bg-violet !border-hairline" />
  </div>
}
