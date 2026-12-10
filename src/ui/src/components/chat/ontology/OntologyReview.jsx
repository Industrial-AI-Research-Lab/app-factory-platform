import {useState} from 'react'
import {Network} from 'lucide-react'
import {Button, Field, Select, Sheet} from '../../ui'
import ReviewCard from '../review/ReviewCard'
import ReviewDecisions from '../review/ReviewDecisions'
import useReviewAction from '../review/useReviewAction'
import AttachmentDownload from '../review/AttachmentDownload'
import {ontologyResult} from '../review/reviewPayload'
import {isPending} from '../review/reviewStatus'
import {schemaLabels} from './ontologyLabels.js'
import useOntology from './useOntology'
import OntologyTabs from './OntologyTabs'

const DECISIONS = ['approve', 'revise', 'reject']

export default function OntologyReview({projectId, message, refetchMessages}) {
  const data = message.data, reference = ontologyResult(data)?.ontology
  const history = Array.isArray(data.ontology_history) ? data.ontology_history : []
  const [open, setOpen] = useState(false), [tab, setTab] = useState('graph')
  const [attempt, setAttempt] = useState(0), [selected, setSelected] = useState(null)
  const [viewReference, setViewReference] = useState(reference)
  const state = useOntology(projectId, viewReference, attempt)
  const action = useReviewAction({projectId, message, refetchMessages})
  const current = viewReference?.sha256 === reference?.sha256
  const pending = isPending(message)
  const editable = pending && current && state.status === 'ready'
  const document = state.document
  const labels = document ? schemaLabels(document) : null
  const versions = [reference, ...history].filter(Boolean)
  function requestChange(element) { setSelected(element); action.setEditing(true) }
  function openTab(value) { setTab(value); setOpen(true) }
  function viewVersion(sha256) {
    setViewReference(versions.find(r => r.sha256 === sha256)); setSelected(null); action.setEditing(false)
  }
  const refine = feedback => action.submit('refine', feedback, {
    ontology_id: reference.ontology_id, version: reference.version, sha256: reference.sha256,
    selected_elements: selected ? [{kind: selected.kind, id: selected.id}] : [],
  })
  const controls = pending && <div className="space-y-3">
    {!current && <p className="text-sm text-warning">Просматривается предыдущая версия. Вернитесь к текущей для решения.</p>}
    <ReviewDecisions action={action} data={data} decisions={DECISIONS} canApprove={editable} canReject={current} onRefine={refine}
      approveLabel={`Утвердить ${reference?.version || ''} и начать сборку`}
      refineLabel={`Изменение ${selected ? `элемента «${selected.label}» (${selected.id})` : 'онтологии'}`}/>
  </div>
  return <ReviewCard icon={Network} title={`Онтология · ${reference?.version || 'версия не указана'}`} message={message}
    decisions={DECISIONS} controls={!open && controls}>
    <details><summary className="text-xs cursor-pointer break-all">Контрольная сумма: {reference?.sha256?.slice(0, 12) || 'не указана'}…</summary>
      <code className="text-xs break-all">{reference?.sha256}</code></details>
    {state.status === 'loading' && <p role="status" className="text-sm">Загрузка и проверка онтологии…</p>}
    {state.status === 'error' && <div role="alert" className="space-y-2 text-sm text-danger"><p>{state.error}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => setAttempt(a => a + 1)}>Повторить загрузку</Button>
        <AttachmentDownload projectId={projectId} reference={viewReference} size="sm"/>
      </div></div>}
    {document && <p className="text-sm">{document.entity_types.length} типов сущностей · {document.relation_types.length} типов связей · {document.observation_types.length} типов наблюдений</p>}
    {history.length > 0 && <p className="text-sm text-ash">Предыдущая версия: {reference.base_version}. Проверьте изменения перед решением.</p>}
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" onClick={() => openTab('graph')} disabled={!document}>Открыть онтологию</Button>
      <Button variant="secondary" onClick={() => openTab('versions')} disabled={!document}>Сравнить версии</Button>
      <Button variant="secondary" onClick={() => openTab('json')}>JSON</Button>
    </div>
    <Sheet open={open} onClose={() => setOpen(false)} title={`Онтология ${viewReference?.version || ''}`}
      description="Проверьте типы, условия измерений и привязки вопросов перед решением." actions={controls}>
      <Field label="Просматриваемая версия" className="mb-4">
        <Select value={viewReference?.sha256 || ''} onChange={e => viewVersion(e.target.value)}>
          {versions.map(r => <option key={r.sha256} value={r.sha256}>{r.version}{r.sha256 === reference?.sha256 ? ' — текущая кандидатура' : ' — только просмотр'}</option>)}
        </Select>
      </Field>
      <OntologyTabs projectId={projectId} tab={tab} onTabChange={setTab} state={state} reference={viewReference} history={history}
        labels={labels} selected={selected} onSelect={setSelected} editable={editable} onRequestChange={requestChange} fallback={data}/>
    </Sheet>
  </ReviewCard>
}
