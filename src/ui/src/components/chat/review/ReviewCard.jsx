import DecisionEffects from '../research/DecisionEffects'
import {JsonDisclosure} from '../research/researchParts'
import {STATUS_CONFIG, reviewStatusText, statusOf} from './reviewStatus'

export default function ReviewCard({icon: Icon, title, subtitle, message, decisions, controls, json, jsonSummary, children}) {
  const config = STATUS_CONFIG[statusOf(message)] || STATUS_CONFIG.pending
  return <section className={`space-y-4 rounded-lg border p-5 text-ink ${config.bgClass}`}>
    <header className="flex items-start gap-3">
      {Icon && <Icon aria-hidden="true" className={`mt-0.5 h-5 w-5 shrink-0 ${config.iconClass}`}/>}
      <div className="min-w-0">
        <h3 className="text-base font-semibold">{title}</h3>
        <p className={`text-sm ${config.headerClass}`}>{reviewStatusText(message)}</p>
        {subtitle && <p className="text-xs text-ash">{subtitle}</p>}
      </div>
    </header>
    {children}
    <DecisionEffects data={message.data} decisions={decisions}/>
    {controls}
    {json !== undefined && <JsonDisclosure value={json} summary={jsonSummary}/>}
  </section>
}
