import {isObject} from './researchStage.js'

const filled = value => typeof value === 'string' && value.trim() !== ''
const isStep = step => isObject(step) && filled(step.node_id)
const stepName = step => (filled(step.label) ? step.label : step.node_id)

export function stageLabel(data) {
  if (filled(data?.workflow_node_label)) return data.workflow_node_label
  if (filled(data?.workflow_node_id)) return data.workflow_node_id
  return null
}

export function nextStepText(data, stopped = false) {
  const recorded = isObject(data) && Object.hasOwn(data, 'next_step')
  const step = recorded ? data.next_step : undefined
  if (stopped) {
    const stoppedText = 'Этап остановлен с ошибкой: следующий шаг по этому результату не начинался.'
    return isStep(step) && step.type !== 'end' ? `${stoppedText} По графу за этапом следует: ${stepName(step)}.` : stoppedText
  }
  if (!recorded) return 'Следующий шаг не записан (сообщение старого формата)'
  if (step === null) return 'Следующий шаг по графу отсутствует'
  if (!isStep(step)) return 'Следующий шаг записан в нераспознанном формате'
  if (step.type === 'end') return 'По графу: завершение'
  return `По сохранённому графу далее: ${stepName(step)}`
}

const DECISION_LABELS = {approve: 'При утверждении', revise: 'При запросе изменений', reject: 'При отклонении'}

function effectText(decision, step) {
  if (step === undefined) return 'Последствие не записано'
  if (step === null) return 'Следующий шаг после этого решения в графе отсутствует'
  if (!isStep(step)) return 'Маршрут записан в нераспознанном формате'
  if (step.type === 'end') return 'Выполнение завершится'
  const name = stepName(step)
  if (decision === 'approve') return `После утверждения начнётся: ${name}`
  if (decision === 'revise') return `Этап «${name}» получит ваш комментарий и подготовит новую версию`
  return step.type === 'phase' ? `Этап «${name}» будет запущен повторно` : `Далее: ${name}`
}

export function rejectEndsRun(nextSteps) {
  return isObject(nextSteps) && isStep(nextSteps.reject) && nextSteps.reject.type === 'end'
}

export function decisionEffects(nextSteps, decisions) {
  if (!isObject(nextSteps)) return null
  return decisions.map(decision => ({
    decision,
    label: DECISION_LABELS[decision],
    text: effectText(decision, Object.hasOwn(nextSteps, decision) ? nextSteps[decision] : undefined),
  }))
}
