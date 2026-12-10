import {Button} from '../../ui'
import {labelOf, valueTypeName} from './ontologyLabels.js'

const KIND_NAMES = {entity: 'Тип сущности', relation: 'Тип связи', observation: 'Наблюдение'}

export default function OntologyInspector({element, labels, highlighted = [], onRequestChange, editable}) {
  if (!element) return <p className="text-sm text-ash">Выберите тип, связь или наблюдение, чтобы проверить поля.</p>
  const fields = element.properties || element.condition_properties || []
  return <section className="space-y-4 text-sm" aria-label="Свойства элемента">
    <div><p className="text-ash">{KIND_NAMES[element.kind]}</p>
      <h3 className="text-base font-semibold text-ink break-words">{element.label}</h3>
      <code className="text-xs break-all text-ash">{element.id}</code></div>
    {element.kind === 'relation' && <p className="break-words">{labelOf(labels, element.source_type)} → {labelOf(labels, element.target_type)}</p>}
    {element.kind === 'observation' && <dl className="space-y-2">
      <div><dt className="text-ash">Тип значения</dt><dd>{valueTypeName(element.value_type)}</dd></div>
      <div><dt className="text-ash">Единица измерения</dt><dd>{element.unit_required ? 'Обязательна' : 'Не обязательна'}</dd></div>
      <div><dt className="text-ash">Тип субъекта</dt><dd>{labelOf(labels, element.subject_type)}</dd></div>
    </dl>}
    {fields.length > 0 && <div><h4 className="mb-2 font-medium">{element.kind === 'observation' ? 'Условия измерения' : 'Поля'}</h4>
      <ul className="divide-y divide-hairline">{fields.map(field => <li key={field.id}
        aria-current={highlighted.includes(field.id) ? 'true' : undefined}
        className={`py-3 ${highlighted.includes(field.id) ? 'rounded bg-info-soft px-2 text-info' : ''}`}>
        <p className="font-medium break-words">{field.label}</p><code className="text-xs break-all">{field.id}</code>
        <p className="mt-1 text-graphite">{valueTypeName(field.value_type)} · {field.required ? 'Обязательное' : 'Необязательное'}</p>
      </li>)}</ul></div>}
    {editable && <Button variant="secondary" size="sm" className="w-full" onClick={() => onRequestChange(element)}>Запросить изменение элемента</Button>}
  </section>
}
