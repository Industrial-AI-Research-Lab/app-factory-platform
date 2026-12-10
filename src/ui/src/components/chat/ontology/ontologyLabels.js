import {ontologyElements} from './ontologyGraphData.js'
import {plural} from '../research/researchLabels.js'

export const VALUE_TYPES = {
  string: 'текст', integer: 'целое число', number: 'число', boolean: 'да/нет', string_list: 'список строк',
}
const FIELD_NAMES = {
  id: 'идентификатор', kind: 'вид', label: 'подпись', value_type: 'тип значения', required: 'обязательность',
  unit_required: 'обязательность единицы измерения', source_type: 'тип-источник', target_type: 'тип-цель',
  subject_type: 'тип субъекта', schema_element_ids: 'элементы схемы', owner: 'владелец',
}
const KINDS = {
  entity: 'тип сущности', relation: 'тип связи', observation: 'наблюдение', property: 'поле', coverage: 'покрытие вопроса',
}

export const fieldName = key => FIELD_NAMES[key] || key
export const valueTypeName = value => VALUE_TYPES[value] || value

export function schemaLabels(document) {
  const labels = new Map()
  for (const element of ontologyElements(document)) {
    labels.set(element.id, element.label)
    for (const field of element.properties || element.condition_properties || []) labels.set(field.id, field.label)
  }
  return labels
}

const countText = (count, one, few, many, none) => count ? `${count} ${plural(count, one, few, many)}` : none

export function typeCaption(element) {
  if (element.kind === 'entity') return countText(element.properties.length, 'поле', 'поля', 'полей', 'без полей')
  const value = `${valueTypeName(element.value_type)}${element.unit_required ? ' с единицей' : ''}`
  return `${value} · ${countText(element.condition_properties.length, 'условие', 'условия', 'условий', 'без условий')}`
}

export const labelOf = (labels, id) => labels?.get(id) || id

export const coverageText = (ids, labels) => ids.map(id => labelOf(labels, id)).join(' · ')

export function changeValueText(value, key) {
  if (value === null || value === undefined) return 'нет значения'
  if (typeof value === 'boolean') return value ? 'да' : 'нет'
  if (key === 'value_type') return valueTypeName(value)
  if (key === 'kind') return KINDS[value] || value
  if (Array.isArray(value)) return value.map(item => changeValueText(item)).join(', ')
  if (typeof value === 'object')
    return Object.entries(value).map(([name, item]) => `${fieldName(name)}: ${changeValueText(item, name)}`).join('\n')
  return String(value)
}
