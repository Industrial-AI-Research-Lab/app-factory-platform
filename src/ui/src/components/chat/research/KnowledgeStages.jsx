import {COLLECTION_COUNTS, COVERAGE_STATUSES, INSPECTION_STATUSES, MERGE_COUNTS, labelOf} from './researchLabels.js'
import {isObject, isValueRef} from './researchStage.js'
import {
  ClampText, Collapsed, DISCLOSURE, Facts, LIST, Limitations, Muted, ResearchDownload, ShortHash, StageSections, Subsection,
  Unavailable, countOf, lengthOf, objectsOf, textOf, textsOf,
} from './researchParts'
import {useAttachmentNames} from './useAttachmentNames.js'


function checksumMatch(recorded, expected, target) {
  if (!textOf(recorded) || !textOf(expected)) return 'не записано'
  if (recorded === expected) return `совпадает ${target}`
  return <span className="text-warning">не совпадает {target}</span>
}

export function useSourceNames(payload) {
  const fetched = useAttachmentNames()
  const manifest = objectsOf(payload.ontology_result?.manifest)
  return id => fetched.get(id) || textOf(manifest.find(item => item.attachment_id === id)?.filename)
}

function SourceDocument({sourceId, names}) {
  if (isValueRef(sourceId)) return <Unavailable/>
  if (!textOf(sourceId)) return <span className="text-ash">источник не указан</span>
  const filename = names.nameOf(sourceId)
  if (!filename) return <ShortHash value={sourceId}/>
  return <span className="inline-flex flex-wrap items-center gap-2">
    <span className="break-words text-ink">{filename}</span>
    <ResearchDownload projectId={names.projectId} file={{attachment_id: sourceId, filename}} label="Скачать"/>
  </span>
}

export function SourceCoverage({coverage, names}) {
  if (coverage === undefined) return <Muted>Покрытие источников не записано в этом результате</Muted>
  const sources = objectsOf(coverage)
  if (!sources.length) return <Muted>Источники в покрытии отсутствуют</Muted>
  return <ul className="space-y-2">{sources.map((source, index) => <li key={index} className="break-words">
    <p className="tabular-nums">
      <SourceDocument sourceId={source.source_id} names={names}/>: {labelOf(COVERAGE_STATUSES, source.status, 'статус не указан')}
      {' · '}Фактов: {countOf(source.fact_count)} · Фрагментов: {lengthOf(source.fragment_ids)}
    </p>
    {textOf(source.reason) && <ClampText label="Причина" text={source.reason}/>}
  </li>)}</ul>
}

function FactBatches({batches}) {
  if (batches === undefined) return <Muted>Пакеты фактов не записаны в этом результате</Muted>
  const items = objectsOf(batches)
  if (!items.length) return <Muted>Пакетов фактов нет</Muted>
  return <ul className="space-y-1">{items.map((batch, index) => <li key={index} className="break-words tabular-nums">
    {textOf(batch.filename) || 'файл не указан'} · Фактов: {countOf(batch.fact_count)} · Контрольная сумма <ShortHash value={batch.sha256}/>
  </li>)}</ul>
}

export function KnowledgeCollectionStage({payload, projectId}) {
  const ontology = payload.approved_ontology, collection = payload.collection, inspection = payload.inspection
  const tables = objectsOf(inspection.tables)
  const names = {nameOf: useSourceNames(payload), projectId}
  return <StageSections
    result={<>
      <p className="break-words">
        Онтология версии {textOf(ontology.version) || 'не указана'} · контрольная сумма <ShortHash value={ontology.sha256}/>
      </p>
      <Facts rows={[['Файл коллекции', textOf(collection.filename) || 'не указан'], ['Контрольная сумма', <ShortHash key="sha" value={collection.sha256}/>]]}/>
      <ResearchDownload projectId={projectId} file={collection} label="Скачать коллекцию"/>
      <p className="tabular-nums">{COLLECTION_COUNTS.map(([key, label]) => `${label}: ${countOf(collection.counts[key])}`).join(' · ')}</p>
      {MERGE_COUNTS.some(([key]) => key in collection.counts) && <p className="tabular-nums">
        {MERGE_COUNTS.filter(([key]) => key in collection.counts).map(([key, label]) => `${label}: ${countOf(collection.counts[key])}`).join(' · ')}
      </p>}
    </>}
    basis={<>
      <Subsection title="Проверка коллекции">
        <Facts rows={[
          ['Статус проверки', labelOf(INSPECTION_STATUSES, inspection.status, 'не указан')],
          ['Контрольная сумма онтологии', checksumMatch(inspection.input_checksums?.ontology_sha256, ontology.sha256, 'с утверждённой')],
          ['Контрольная сумма коллекции', checksumMatch(inspection.collection_sha256, collection.sha256, 'с файлом коллекции')],
        ]}/>
      </Subsection>
      {Array.isArray(payload.source_coverage)
        ? <Collapsed summary="Покрытие по книгам" count={objectsOf(payload.source_coverage).length}>
            <SourceCoverage coverage={payload.source_coverage} names={names}/>
          </Collapsed>
        : <Subsection title="Покрытие источников"><SourceCoverage coverage={payload.source_coverage} names={names}/></Subsection>}
      {Array.isArray(payload.fact_batches)
        ? <Collapsed summary="Пакеты фактов" count={objectsOf(payload.fact_batches).length}>
            <FactBatches batches={payload.fact_batches}/>
          </Collapsed>
        : <Subsection title="Пакеты фактов"><FactBatches batches={payload.fact_batches}/></Subsection>}
      {tables.length > 0 && <details>
        <summary className={DISCLOSURE}>Таблицы коллекции ({tables.length})</summary>
        <ul className="mt-2 space-y-1">{tables.map((table, index) => <li key={index} className="break-words">
          <code className="text-ink">{textOf(table.name) || 'без имени'}</code>: {textsOf(table.columns).join(', ')}
        </li>)}</ul>
      </details>}
    </>}
    limits={<Limitations items={payload.limitations}/>}
  />
}

export function SourceRefs({refs, names}) {
  const items = objectsOf(refs)
  if (!items.length) return <Muted>Ссылки на источники не записаны</Muted>
  return <div className="space-y-1">
    <p className="text-xs text-ash">Источники ответа</p>
    <ul className="flex flex-wrap gap-x-4 gap-y-1">{items.map((ref, index) => <li key={index} className="break-words text-xs">
      <SourceDocument sourceId={ref.source_id} names={names}/> / <ShortHash value={ref.fragment_id}/>
    </li>)}</ul>
  </div>
}

function Answer({answer, names}) {
  return <li className="space-y-2 py-3">
    <p className="break-words font-medium text-ink">{textOf(answer.question) || 'Вопрос не записан'}</p>
    <ClampText text={textOf(answer.answer) || 'Ответ не записан'}/>
    <SourceRefs refs={answer.source_refs} names={names}/>
  </li>
}

function QueryResult({query, collectionSha, projectId, title}) {
  return <li className="space-y-2 py-3">
    <p className="break-words font-medium text-ink">{title || textOf(query.question) || 'Вопрос не записан'}</p>
    <p className="tabular-nums text-ash">Строк: {countOf(query.row_count)}</p>
    {query.truncated === true && <p className="text-warning">Результат усечён: сохранены не все строки</p>}
    {textOf(query.collection_sha256) && query.collection_sha256 !== collectionSha &&
      <p className="text-warning">Запрос выполнен по другой версии коллекции</p>}
    <ResearchDownload projectId={projectId} file={query} label="Скачать JSON"/>
    {textOf(query.sql) && <details>
      <summary className={DISCLOSURE}>SQL-запрос</summary>
      <pre className="mt-2 overflow-x-auto rounded-lg border border-hairline bg-canvas p-3 text-xs text-graphite">{query.sql}</pre>
    </details>}
  </li>
}

const REPORT_VIEW_LABELS = {observations: 'Наблюдения', coverage: 'Покрытие по книгам', schema_counts: 'Счётчики по типам'}

function reportViewsOf(views) {
  return Object.entries(views).filter(([, view]) => isObject(view))
}

export function KnowledgeAnalysisStage({payload, projectId}) {
  const answers = objectsOf(payload.answers), queries = objectsOf(payload.query_results)
  const title = textOf(payload.report_data?.title)
  const names = {nameOf: useSourceNames(payload), projectId}
  return <StageSections
    result={<>
      <p className="tabular-nums">Ответов: {answers.length} · Результатов запросов: {queries.length}</p>
      <Facts rows={[
        ...(title ? [['Заголовок отчёта', title]] : []),
        ['Коллекция', <ShortHash key="sha" value={payload.collection_sha256}/>],
      ]}/>
    </>}
    basis={<>
      <Subsection title="Ответы">
        {answers.length ? <ul className={LIST}>{answers.map((answer, index) => <Answer key={index} answer={answer} names={names}/>)}</ul>
          : <Muted>Ответов нет</Muted>}
      </Subsection>
      {queries.length
        ? <Collapsed summary="Результаты запросов" count={queries.length}>
            <ul className={LIST}>{queries.map((query, index) =>
              <QueryResult key={index} query={query} collectionSha={payload.collection_sha256} projectId={projectId}/>)}</ul>
          </Collapsed>
        : <Muted>Результатов запросов нет</Muted>}
      {isObject(payload.fact_graph) && <Collapsed summary="Запрос связей для графа фактов">
        <ul className={LIST}><QueryResult query={payload.fact_graph} collectionSha={payload.collection_sha256}
          projectId={projectId} title="Связи коллекции для графа фактов в отчёте"/></ul>
      </Collapsed>}
      {isObject(payload.report_views) && <Collapsed summary="Виды отчёта" count={reportViewsOf(payload.report_views).length}>
        <ul className={LIST}>{reportViewsOf(payload.report_views).map(([key, view]) => <QueryResult key={key} query={view}
          collectionSha={payload.collection_sha256} projectId={projectId}
          title={`${REPORT_VIEW_LABELS[key] || key}: ${textOf(view.filename) || 'файл не указан'}`}/>)}</ul>
      </Collapsed>}
    </>}
    limits={<Limitations items={payload.limitations}/>}
  />
}
