import { useTranslation } from '../../localization/useTranslation'
import { maskBrand } from '../../utils/brand'
import { stageLabel, nextStepText, decisionEffects } from './workflowStage'

export default function WorkflowStage({ data, failed = false, decisions }) {
  const t = useTranslation()
  const stage = stageLabel(data)
  if (!stage && !Object.hasOwn(data || {}, 'next_step') && !Object.hasOwn(data || {}, 'next_steps')) return null
  const effects = decisions && decisionEffects(data?.next_steps, decisions, t)
  return (
    <div className="my-3 space-y-1 text-xs text-ash break-words">
      {stage && <p className="font-medium text-graphite">{t('projectsUi.stage.heading', { name: maskBrand(stage) })}</p>}
      {!decisions && <p>{maskBrand(nextStepText(data, failed, t))}</p>}
      {effects?.map(effect => <p key={effect.decision}><span className="font-medium">{effect.label}:</span> {maskBrand(effect.text)}</p>)}
    </div>
  )
}
