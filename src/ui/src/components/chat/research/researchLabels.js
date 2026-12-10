export const EVIDENCE_LEVELS = {
  statement: 'Заявление',
  laboratory: 'Лабораторные данные',
  field: 'Полевые испытания',
  operational: 'Промышленная эксплуатация',
  not_established: 'Не установлен',
}
export const PUBLICATION_DECISIONS = {include: 'Включено', exclude: 'Исключено', uncertain: 'Не определено'}
export const COMPANY_ROLES = {developer: 'разработчик', adopter: 'внедряет', partner: 'партнёр'}
export const ADOPTION_STAGES = {announced: 'Объявлено', pilot: 'Пилот', deployed: 'Внедрено'}
export const SEARCH_TOPICS = {general: 'общий поиск', news: 'новости'}
export const DATE_ASSESSMENTS = {accepted: 'Дата принята', rejected: 'Дата отклонена'}
export const NOTE_RESOLUTIONS = {resolved: 'Решено', unresolved: 'Не решено'}
export const FORMAT_STATUSES = {ready: 'Готов', failed: 'Ошибка'}
export const TEMPLATE_NAMES = {news: 'новостной отчёт', knowledge: 'отчёт по коллекции знаний'}
export const INSPECTION_STATUSES = {ok: 'пройдена', error: 'не пройдена'}
export const COVERAGE_STATUSES = {facts: 'Факты найдены', no_supported_facts: 'Нет подтверждённых фактов'}
export const COLLECTION_COUNTS = [
  ['nodes', 'Узлы'], ['relations', 'Связи'], ['observations', 'Наблюдения'],
  ['fragments', 'Фрагменты'], ['source_status', 'Статусы источников'],
]
export const MERGE_COUNTS = [['merged_entities', 'Слито сущностей'], ['property_conflicts', 'Конфликтов свойств']]

export function labelOf(labels, value, missing = 'не указано') {
  if (typeof value !== 'string' || !value) return missing
  return Object.hasOwn(labels, value) ? labels[value] : value
}

export function plural(count, one, few, many) {
  const tens = count % 100, units = count % 10
  if (tens >= 11 && tens <= 14) return many
  if (units === 1) return one
  return units >= 2 && units <= 4 ? few : many
}

export function formatBytes(value) {
  if (!Number.isInteger(value) || value < 0) return 'не указан'
  if (value < 1024) return `${value} Б`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} КБ`
  return `${(value / 1024 / 1024).toFixed(1)} МБ`
}
