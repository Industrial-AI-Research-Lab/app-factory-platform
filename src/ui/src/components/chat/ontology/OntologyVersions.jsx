import {useMemo, useState} from 'react'
import {Field, Select} from '../../ui'
import useOntology from './useOntology'
import {diffOntology} from './ontologyDiff'
import {changeValueText, fieldName} from './ontologyLabels.js'

const CHANGES = {added: 'Добавлено', removed: 'Удалено', modified: 'Изменено'}

function Comparison({projectId, reference, document}) {
  const state = useOntology(projectId, reference)
  const changes = useMemo(() => state.document ? diffOntology(state.document, document) : [], [state.document, document])
  if (state.status === 'loading') return <p role="status">Загрузка предыдущей версии…</p>
  if (state.status === 'error') return <p role="alert" className="text-danger">Сравнение недоступно: {state.error}</p>
  return <div className="space-y-3">
    <p className="text-sm text-ash">Изменения {reference.version} → {document.version}. Смена ID отображается как удаление и добавление.</p>
    {!changes.length && <p>Структура схемы не изменилась.</p>}
    <ul className="divide-y divide-hairline">{changes.map((item, i) => <li key={i} className="py-3">
      <p className="font-medium">{CHANGES[item.change]}: <code className="break-all">{item.id}</code> {item.path && fieldName(item.path)}</p>
      <div className="grid md:grid-cols-2 gap-2 mt-2 text-xs">
        <pre className="whitespace-pre-wrap break-words rounded-lg border border-hairline bg-canvas p-2">Было: {changeValueText(item.before, item.path)}</pre>
        <pre className="whitespace-pre-wrap break-words rounded-lg border border-hairline bg-canvas p-2">Стало: {changeValueText(item.after, item.path)}</pre>
      </div>
    </li>)}</ul>
  </div>
}

export default function OntologyVersions({projectId, history, document}) {
  const [index, setIndex] = useState(history.length - 1)
  if (!history.length) return <p className="text-ash">Сравнение недоступно: ссылка на предыдущую версию не сохранена.</p>
  const reference = history[index] || history[history.length - 1]
  return <section className="space-y-4">
    <Field label="Сравнить с">
      <Select value={index} onChange={e => setIndex(Number(e.target.value))}>
        {history.map((ref, i) => <option key={ref.sha256} value={i}>{ref.version} · {ref.sha256.slice(0, 10)}</option>)}
      </Select>
    </Field>
    <Comparison key={reference.sha256} projectId={projectId} reference={reference} document={document}/>
  </section>
}
