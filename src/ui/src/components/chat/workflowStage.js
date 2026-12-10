const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const filled = value => typeof value === 'string' && value.trim() !== ''
const isStep = step => object(step) && filled(step.node_id)
const name = step => filled(step.label) ? step.label : step.node_id

export function stageLabel(data) {
  if (filled(data?.workflow_node_label)) return data.workflow_node_label
  return filled(data?.workflow_node_id) ? data.workflow_node_id : null
}

export function nextStepText(data, failed, t) {
  const step = data?.next_step
  if (failed) {
    return isStep(step) && step.type !== 'end'
      ? t('projectsUi.stage.failedWithNext', { name: name(step) })
      : t('projectsUi.stage.failed')
  }
  if (!object(data) || !Object.hasOwn(data, 'next_step')) return t('projectsUi.stage.notRecorded')
  if (step === null) return t('projectsUi.stage.noNext')
  if (!isStep(step)) return t('projectsUi.stage.invalid')
  if (step.type === 'end') return t('projectsUi.stage.completion')
  return t('projectsUi.stage.next', { name: name(step) })
}

function decisionText(step, decision, t) {
  if (step === null) return t('projectsUi.stage.noRoute')
  if (step === undefined) return t('projectsUi.stage.routeUnknown')
  if (!isStep(step)) return t('projectsUi.stage.invalidRoute')
  if (step.type === 'end') return t(decision === 'reject' ? 'projectsUi.stage.rejectEnd' : 'projectsUi.stage.finish')
  return t(decision === 'revise' ? 'projectsUi.stage.reviseAt' : 'projectsUi.stage.continueTo', { name: name(step) })
}

export function decisionEffects(steps, decisions, t) {
  if (!object(steps)) return null
  return decisions.map(decision => ({
    decision,
    label: t(`projectsUi.stage.decision.${decision}`),
    text: decisionText(steps[decision], decision, t),
  }))
}
