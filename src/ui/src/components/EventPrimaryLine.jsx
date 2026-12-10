import { cleanAgentName, isFailureEvent } from '../utils/eventFacets'
import EventModelCog from './EventModelCog'
import { maskBrand } from '../utils/brand'
import { useTranslation } from '../localization/useTranslation'

const AgentChip = ({ children }) => (
  <span className="text-xs font-semibold text-ink bg-mist border border-hairline rounded px-2 py-0.5">{children}</span>
)
const ToolChip = ({ children }) => (
  <span className="font-mono text-xs text-info bg-info-soft border border-info-line rounded px-2 py-0.5">{children}</span>
)
const ResultBadge = ({ error, children }) => (
  <span className={`inline-flex items-center gap-1 text-xs font-semibold rounded px-2 py-0.5 ${error ? 'text-danger bg-danger-soft' : 'text-success bg-success-soft'}`}>{children}</span>
)

function agentLabelOf(event) {
  const d = event?.data || {}
  return event._agentLabel
    || d.agent_display_name
    || (d.agent_id ? cleanAgentName(d.agent_id) : (d.parent_agent ? cleanAgentName(d.parent_agent) : ''))
}

/**
 * A row leads with identity — who did what to which tool, and the outcome —
 * instead of the mechanical event type. Only generic, cross-tool
 * result fields are surfaced (status, a delegate target, a filename, a count);
 * per-tool result shapes stay in the raw expand and are never parsed here. Event
 * types with no agent/tool identity fall back to the passed `summary` text.
 * `event._agentLabel` is the run-consistent label from annotateEvents when
 * present; otherwise it is derived locally so this works for any caller.
 */
export default function EventPrimaryLine({ event, summary }) {
  const t = useTranslation()
  const type = event?.type || ''
  const d = event?.data || {}
  const agentLabel = maskBrand(agentLabelOf(event))
  const agent = agentLabel ? <AgentChip>{agentLabel}</AgentChip> : null
  const fallback = <span className="text-sm font-medium text-ink truncate">{summary}</span>

  if (type === 'agent.streaming.tool_call.result' || type === 'tool_executed') {
    const tool = maskBrand(d.name || d.tool || d.tool_id) || t('projectsUi.traceTab.legend.amber')
    const r = d.result || {}
    const error = isFailureEvent(type, d)
    let detail = t(error ? 'projectsUi.eventFacet.status.error' : 'projectsUi.eventFacet.status.success')
    if (!error) {
      if (r.agent_id) detail = `→ ${maskBrand(cleanAgentName(r.agent_id))}`
      else if (r.filename) detail = maskBrand(String(r.filename))
      else if (typeof r.count === 'number') detail = t('projectsUi.eventSummary.itemCount', { count: r.count })
    }
    return (
      <span className="flex items-center gap-2 flex-wrap min-w-0">
        {agent}<span className="text-sm text-ash">{t('projectsUi.eventSummary.called')}</span><ToolChip>{tool}</ToolChip>
        <ResultBadge error={error}>{detail}</ResultBadge>
        <EventModelCog event={event} />
      </span>
    )
  }
  if (type === 'task_attempt') {
    return (
      <span className="flex items-center gap-2 flex-wrap min-w-0">
        {agent}<span className="text-sm text-ash">{t('projectsUi.eventSummary.started')}</span>
        <span className="text-sm text-ink font-medium truncate">{maskBrand(d.task_description) || maskBrand(d.task_type) || t('projectsUi.eventSummary.task')}</span>
        <EventModelCog event={event} />
      </span>
    )
  }
  if (type === 'agent.streaming.text.done') {
    return (
      <span className="flex items-center gap-2 flex-wrap min-w-0">
        {agent}<span className="text-sm text-ash">{t('projectsUi.eventSummary.producedOutput')}</span>
        <span className="text-xs text-info bg-info-soft rounded px-2 py-0.5">{t('projectsUi.eventSummary.characterCount', { count: (d.content || '').length })}</span>
        <EventModelCog event={event} />
      </span>
    )
  }
  if (type.startsWith('agent.delegation')) {
    const verb = t(type.endsWith('.started') ? 'projectsUi.eventSummary.delegatedTo'
      : type.endsWith('.failed') ? 'projectsUi.eventSummary.delegationRejected' : 'projectsUi.eventSummary.returnedFrom')
    const other = d.child_agent || d.parent_agent
    const otherLabel = other ? maskBrand(cleanAgentName(other)) : ''
    return (
      <span className="flex items-center gap-2 flex-wrap min-w-0">
        {agent}<span className="text-sm text-ash">{verb}</span>
        {otherLabel && <AgentChip>{otherLabel}</AgentChip>}
        <EventModelCog event={event} />
      </span>
    )
  }
  return fallback
}
