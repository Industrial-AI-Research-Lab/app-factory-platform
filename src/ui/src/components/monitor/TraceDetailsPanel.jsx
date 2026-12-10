import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { maskBrand, maskBrandJson } from '../../utils/brand'
import { withJsonTextExpanded } from '../../utils/toolResultDisplay'

const TOOL_NODE_TYPES = new Set(['tool', 'tool_call', 'tool_result', 'result'])

function metadataRows(details, selected, { t, formatDate, formatNumber }) {
  return [
    [t('projectsUi.traceNode.agent'), maskBrand(details.agent_display_name || details.agent_name || details.agent_id)],
    [t('projectsUi.traceTab.legend.amber'), maskBrand(details.tool_name)],
    [t('projectsUi.traceDetailsPanel.callId'), maskBrand(details.tool_call_id)],
    [t('projectsUi.traceDetailsPanel.sourceMessage'), maskBrand(details.source_message_id)],
    [t('projectsUi.runsPanel.run'), maskBrand(details.run_id)],
    [t('projectsUi.eventSummary.task'), maskBrand(details.task_id)],
    [t('projectsUi.traceTab.legend.cyan'), maskBrand(details.workflow_node_id)],
    [t('projectsUi.traceDetailsPanel.sequence'), formatNumber(details.sequence)],
    [t('projectsUi.traceDetailsPanel.created'), formatDate(details.created_at)],
    [t('projectsUi.overviewTab.status'), details.display_status && details.display_status !== 'unknown'
      ? t(`projects.status.${details.display_status}`, { defaultValue: details.display_status }) : undefined],
    [t('projectsUi.traceDetailsPanel.resultRecorded'), details.result_recorded === true ? t('projectsUi.traceDetailsPanel.yes') : undefined],
    [t('projectsUi.traceDetailsPanel.correlation'), details.correlation || selected.correlation],
  ].filter(([, value]) => value !== undefined && value !== null && value !== '')
}

function PayloadBlock({ label, value }) {
  if (value === undefined || value === null) return null
  return <section className="mt-3">
    <h5 className="text-xs font-semibold uppercase tracking-wide text-graphite">{label}</h5>
    <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded border border-hairline bg-canvas p-2 text-xs text-ink">{typeof value === 'string' ? maskBrand(value) : maskBrandJson(value)}</pre>
  </section>
}

export default function TraceDetailsPanel({ selected, payloadLoading, onLoadPayload }) {
  const t = useTranslation()
  const { formatDate, formatNumber } = useLocaleFormat()
  if (!selected || !TOOL_NODE_TYPES.has(selected.type)) return null
  const details = selected.details || {}
  const payloads = details.payloads || {}
  const resultPayload = payloads.result ?? details.payload
  const canLoad = Boolean(details.payload_available) && typeof onLoadPayload === 'function'

  return <section className="mt-4 border-t border-hairline pt-3" aria-label={t('projectsUi.traceDetailsPanel.toolMetadata')}>
    <h4 className="text-xs font-semibold uppercase tracking-wide text-warning">
      {selected.type === 'tool_result' || selected.type === 'result' ? t('projectsUi.traceDetailsPanel.toolResult') : t('projectsUi.traceDetailsPanel.toolCall')}{' '}{t('projectsUi.traceDetailsPanel.details')}
    </h4>
    <dl className="mt-2 space-y-1 text-xs">
      {metadataRows(details, selected, { t, formatDate, formatNumber }).map(([label, value]) => <div className="flex gap-2" key={label}>
        <dt className="w-28 shrink-0 text-ash">{label}</dt>
        <dd className="min-w-0 break-words font-mono text-graphite">{String(value)}</dd>
      </div>)}
    </dl>
    <button type="button" className="mt-3 rounded bg-action text-action-fg px-2 py-1 text-xs hover:bg-action-hover disabled:cursor-not-allowed disabled:opacity-50" disabled={payloadLoading || !canLoad} onClick={onLoadPayload}>
      {payloadLoading ? t('projectsUi.shared.loading') : canLoad ? t('projectsUi.traceDetailsPanel.loadPayload') : t('projectsUi.traceDetailsPanel.payloadUnavailable')}
    </button>
    <PayloadBlock label={t('projectsUi.traceDetailsPanel.arguments')} value={payloads.arguments} />
    <PayloadBlock label={t('projectsUi.traceDetailsPanel.result')} value={withJsonTextExpanded(resultPayload)} />
  </section>
}
