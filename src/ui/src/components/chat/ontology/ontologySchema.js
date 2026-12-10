import {isObject} from '../research/researchStage.js'

export function ontologyError(code, message) { return Object.assign(new Error(message), {code}) }

const text = value => typeof value === 'string' && value.trim() !== ''
const labelled = item => isObject(item) && text(item.id) && text(item.label)
const fieldList = list => Array.isArray(list) && list.every(labelled)

// Only what the graph, inspector and coverage views read. The producer
// (domain-research) owns the schema rules; the sha256 in the reference pins the bytes.
export function validateOntology(document, reference) {
  const invalid = () => { throw ontologyError('invalid_ontology', 'Некорректная структура или версия онтологии') }
  if (!isObject(document) || document.ontology_id !== reference.ontology_id || document.version !== reference.version) invalid()
  const {entity_types, relation_types, observation_types, coverage} = document
  if (![entity_types, relation_types, observation_types, coverage].every(Array.isArray)) invalid()
  if (!entity_types.every(entity => labelled(entity) && fieldList(entity.properties))) invalid()
  if (!relation_types.every(labelled)) invalid()
  if (!observation_types.every(observation => labelled(observation) && fieldList(observation.condition_properties))) invalid()
  if (!coverage.every(item => isObject(item) && text(item.question_id) && Array.isArray(item.schema_element_ids))) invalid()
  return document
}
