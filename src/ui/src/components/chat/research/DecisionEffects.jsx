import {Fragment} from 'react'
import {decisionEffects} from './researchSteps.js'

export default function DecisionEffects({data, decisions}) {
  const effects = decisionEffects(data?.next_steps, decisions)
  return <section className="space-y-2 border-t border-hairline pt-4 text-sm">
    <h4 className="font-semibold text-ink">Последствия решения</h4>
    {effects
      ? <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_minmax(0,1fr)]">
        {effects.map(effect => <Fragment key={effect.decision}>
          <dt className="text-ash">{effect.label}</dt>
          <dd className="mb-1 break-words text-ink sm:mb-0">{effect.text}</dd>
        </Fragment>)}
      </dl>
      : <p className="text-ash">Последствия не записаны в этом согласовании</p>}
  </section>
}
