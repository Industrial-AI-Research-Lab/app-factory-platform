import {useState} from 'react'
import * as Tabs from '@radix-ui/react-tabs'
import {Button} from '../../ui'
import {copyTextToClipboard} from '../../../utils/exportBytes'
import AttachmentDownload from '../review/AttachmentDownload'
import {ontologyElements} from './ontologyGraphData.js'
import {coverageText} from './ontologyLabels.js'
import OntologyGraph from './OntologyGraph'
import OntologyInspector from './OntologyInspector'
import OntologyVersions from './OntologyVersions'

const TABS = [['graph', 'Граф'], ['fields', 'Типы и поля'], ['coverage', 'Контрольные вопросы'], ['versions', 'Изменения'], ['json', 'JSON']]
const TRIGGER = 'border-b-2 border-transparent px-3 py-2 text-sm text-ash data-[state=active]:border-ink data-[state=active]:text-ink'

export default function OntologyTabs({projectId, tab, onTabChange, state, reference, history, labels, selected, onSelect, editable, onRequestChange, fallback}) {
  const [question, setQuestion] = useState('')
  const [copied, setCopied] = useState('')
  const document = state.document
  const json = JSON.stringify(document || fallback, null, 2)
  async function copy() {
    try { await copyTextToClipboard(json); setCopied('Скопировано') }
    catch { setCopied('Не удалось скопировать. Выделите JSON вручную.') }
  }
  return <Tabs.Root value={tab} onValueChange={onTabChange}>
    <Tabs.List className="mb-4 flex flex-wrap border-b border-hairline" aria-label="Представление онтологии">
      {TABS.map(([id, label]) => <Tabs.Trigger key={id} value={id} className={TRIGGER}>{label}</Tabs.Trigger>)}
    </Tabs.List>
    {state.status !== 'ready' && <p role={state.status === 'error' ? 'alert' : 'status'} className={state.status === 'error' ? 'text-danger' : ''}>
      {state.error || 'Проверка файла…'}
    </p>}
    {document && <>
      <Tabs.Content value="graph">
        <OntologyGraph key={reference.sha256 + question} initialQuestion={question} document={document} selected={selected}
          onSelect={onSelect} editable={editable} onRequestChange={onRequestChange}/>
      </Tabs.Content>
      <Tabs.Content value="fields"><div className="grid gap-6 md:grid-cols-2">{ontologyElements(document).map(element =>
        <div className="border-b border-hairline pb-5" key={element.id}>
          <OntologyInspector element={element} labels={labels} editable={editable} onRequestChange={onRequestChange}/>
        </div>)}</div></Tabs.Content>
      <Tabs.Content value="coverage"><ul className="space-y-4">{document.coverage.map(c => <li key={c.question_id} className="space-y-1">
        <Button variant="secondary" size="sm" onClick={() => {setQuestion(c.question_id); onSelect(null); onTabChange('graph')}}>{c.question_id}</Button>
        <p className="text-sm text-graphite break-words">{coverageText(c.schema_element_ids, labels)}</p>
        <p className="text-xs text-ash">Элементы схемы для вопроса; полнота ответа проверяется человеком.</p>
      </li>)}</ul></Tabs.Content>
      <Tabs.Content value="versions">
        <OntologyVersions projectId={projectId} history={history.filter(r => r.sha256 !== reference.sha256)} document={document}/>
      </Tabs.Content>
    </>}
    <Tabs.Content value="json">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <AttachmentDownload projectId={projectId} reference={reference} size="sm"/>
        <Button variant="secondary" size="sm" onClick={copy}>Копировать JSON</Button>
        <span role="status" className="text-xs text-ash">{copied}</span>
      </div>
      <pre className="whitespace-pre-wrap break-words rounded-lg border border-hairline bg-canvas p-3 text-xs text-graphite">{json}</pre>
    </Tabs.Content>
  </Tabs.Root>
}
