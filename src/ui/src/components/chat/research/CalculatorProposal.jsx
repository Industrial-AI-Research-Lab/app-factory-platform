import {Facts, MALFORMED, Section, Subsection, TextList, malformed, plainText, textOf} from './researchParts'
import {isObject} from './researchStage.js'

const YES_NO = {true: 'да', false: 'нет'}
const fmt = value => (typeof value === 'boolean' ? YES_NO[value] : typeof value === 'number' ? String(value) : MALFORMED)
const unitText = value => (value === null ? 'без единицы' : plainText(value, MALFORMED))
const COMPARE = {'<': '<', '<=': '≤', '>': '>', '>=': '≥'}

function labelUnit(item) {
  if (!isObject(item)) return MALFORMED
  return `${plainText(item.label, MALFORMED)} (${unitText(item.unit)})`
}

function inputLabelUnit(item) {
  if (!isObject(item)) return MALFORMED
  return `${plainText(item.label, MALFORMED)} (${plainText(item.id, MALFORMED)}, ${unitText(item.unit)})`
}

function outputsText(outputs) {
  if (!Array.isArray(outputs) || !outputs.length) return MALFORMED
  return outputs.map(labelUnit).join(', ')
}

function conditionFiltersText(filters) {
  if (!isObject(filters) || !Object.keys(filters).length) return 'нет'
  return Object.keys(filters)
    .map(key => (isObject(filters[key]) && filters[key].required === true ? `${key} (обязательно)` : key))
    .join(', ')
}

function collectionInputText(input) {
  const binding = isObject(input.binding) ? input.binding : {}
  const subjectType = malformed(binding.subject_type) ? MALFORMED : textOf(binding.subject_type) || '—'
  return `${inputLabelUnit(input)} — из коллекции: тип наблюдения ${plainText(binding.observation_type, MALFORMED)}, ` +
    `объект ${subjectType}, условия: ${conditionFiltersText(binding.condition_filters)}`
}

function userInputText(input) {
  const range = Array.isArray(input.range) && input.range.length === 2 ? `${fmt(input.range[0])}–${fmt(input.range[1])}` : MALFORMED
  return `${inputLabelUnit(input)} — вводит пользователь: по умолчанию ${fmt(input.default)}, диапазон ${range}`
}

function inputText(input) {
  if (!isObject(input)) return MALFORMED
  if (input.source === 'collection') return collectionInputText(input)
  if (input.source === 'user') return userInputText(input)
  return MALFORMED
}

function thresholdSourceText(threshold) {
  if (threshold.source === 'assumption') return 'допущение'
  const source = plainText(threshold.source, null)
  return source && source !== MALFORMED ? `наблюдение ${source}` : MALFORMED
}

function thresholdText(threshold) {
  if (!isObject(threshold)) return MALFORMED
  const symbol = COMPARE[threshold.compare] || MALFORMED
  return `${plainText(threshold.label, MALFORMED)}: ${symbol} ${fmt(threshold.value)} (источник: ${thresholdSourceText(threshold)})`
}

const conditionValueText = value => (typeof value === 'number' || typeof value === 'boolean' ? fmt(value) : plainText(value, MALFORMED))

function conditionsText(conditions) {
  if (conditions == null) return ''
  if (!isObject(conditions)) return MALFORMED
  if (!Object.keys(conditions).length) return ''
  return Object.entries(conditions)
    .map(([key, value]) => `${key}: ${conditionValueText(value)}`)
    .join(', ')
}

function evidenceText(row) {
  if (!isObject(row)) return MALFORMED
  const base = `${plainText(row.subject_label, MALFORMED)} · ${fmt(row.value)} ${unitText(row.unit)}`
  const conditions = conditionsText(row.conditions)
  return conditions ? `${base} · ${conditions}` : base
}

export function gapText(gap) {
  if (!isObject(gap)) return MALFORMED
  return `${plainText(gap.candidate, 'не указано')} — ${plainText(gap.reason, 'не указано')}`
}

export default function CalculatorProposal({proposal}) {
  const spec = isObject(proposal?.spec) ? proposal.spec : {}
  const inputs = Array.isArray(spec.inputs) ? spec.inputs : []
  const thresholds = Array.isArray(spec.thresholds) ? spec.thresholds : []
  const evidence = Array.isArray(proposal?.evidence) ? proposal.evidence.slice(0, 20) : []
  return <Section title={plainText(spec.title, MALFORMED)}>
    <p>{plainText(spec.purpose, 'Назначение не указано')}</p>
    <Facts rows={[
      ['Формула', <code key="formula">{plainText(spec.formula, MALFORMED)}</code>],
      ['Результат', outputsText(spec.outputs)],
    ]}/>
    <Subsection title="Входы">
      <TextList items={inputs.map(inputText)} empty="Входы не указаны"/>
    </Subsection>
    <Subsection title="Пороги">
      <TextList items={thresholds.map(thresholdText)} empty="Порогов нет"/>
    </Subsection>
    <Subsection title="Доказательные строки">
      <TextList items={evidence.map(evidenceText)} empty="Доказательные строки не записаны"/>
    </Subsection>
    <Subsection title="Обоснование">
      <p>{plainText(proposal?.rationale, 'Обоснование не записано')}</p>
    </Subsection>
    <Subsection title="Область применимости">
      <TextList items={spec.validity} empty="Область применимости не указана"/>
    </Subsection>
    <Subsection title="Допущения">
      <TextList items={spec.assumptions} empty="Допущения не записаны"/>
    </Subsection>
  </Section>
}
