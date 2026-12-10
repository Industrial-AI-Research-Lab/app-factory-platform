import {NOTE_RESOLUTIONS, labelOf, plural} from './researchLabels.js'
import {DateAssessments, EventList, NewsSources, PublicationList, decisionSummary, newsSourcesOf} from './NewsParts'
import {Badge} from '../../ui'
import {
  ClampText, DISCLOSURE, Facts, LIST, Limitations, Muted, ResearchDownload, ShortHash, StageSections, Subsection,
  countOf, lengthOf, objectsOf, textOf,
} from './researchParts'

const queryRow = brief => ['Запрос', textOf(brief?.query) || 'не указан']

function sourcesText(snapshot) {
  const sources = Array.isArray(snapshot.source_ids) ? snapshot.source_ids : snapshot.sources
  if (!Array.isArray(sources)) return ''
  const count = sources.length
  return ` · ${count} ${plural(count, 'источник', 'источника', 'источников')}`
}

export function NewsSnapshotStage({payload, projectId}) {
  const publications = objectsOf(payload.decisions.publications), events = objectsOf(payload.decisions.events)
  return <NewsSources.Provider value={newsSourcesOf(payload.snapshot)}><StageSections
    result={<>
      <Facts rows={[queryRow(payload.brief)]}/>
      <p>Снимок источников: {textOf(payload.snapshot.filename) || 'файл не указан'}{sourcesText(payload.snapshot)}</p>
      <ResearchDownload projectId={projectId} file={payload.snapshot} label="Скачать снимок источников"/>
      <p className="tabular-nums">Публикации — {decisionSummary(publications)}</p>
      <p className="tabular-nums">Событий: {events.length}</p>
    </>}
    basis={<>
      <Subsection title="Решения по публикациям"><PublicationList publications={publications}/></Subsection>
      <Subsection title="События"><EventList events={events}/></Subsection>
    </>}
    limits={<Limitations items={payload.limitations}/>}
  /></NewsSources.Provider>
}

function Finding({finding}) {
  return <li className="space-y-1 py-3">
    {textOf(finding.id) && <p className="text-xs text-ash">{finding.id}</p>}
    <ClampText label="Проблема" text={textOf(finding.issue) || 'не описана'}/>
    <ClampText label="Действие" text={textOf(finding.action) || 'не указано'}/>
    <p className="text-xs text-ash tabular-nums">
      Затронуто событий: {lengthOf(finding.event_ids)} · источников: {lengthOf(finding.source_ids)}
    </p>
  </li>
}

export function NewsReviewStage({payload}) {
  const findings = objectsOf(payload.findings), reviewed = objectsOf(payload.reviewed_events)
  return <StageSections
    result={<>
      <p className="tabular-nums">
        Замечаний: {findings.length} · Проверено событий: {reviewed.length} · Оценок дат: {lengthOf(payload.date_assessments)}
      </p>
      <Facts rows={[['Контрольная сумма снимка источников', <ShortHash key="sha" value={payload.snapshot_sha256}/>]]}/>
    </>}
    basis={<>
      <Subsection title="Замечания рецензента">
        {findings.length ? <ul className={LIST}>{findings.map((finding, index) => <Finding key={index} finding={finding}/>)}</ul>
          : <Muted>Замечаний нет</Muted>}
      </Subsection>
      <Subsection title="Оценка дат"><DateAssessments items={payload.date_assessments}/></Subsection>
      {reviewed.length > 0 && <details>
        <summary className={DISCLOSURE}>Проверенные события ({reviewed.length})</summary>
        <EventList events={reviewed}/>
      </details>}
    </>}
    limits={<Limitations items={payload.limitations}/>}
  />
}

function Note({note}) {
  const resolved = note.resolution === 'resolved'
  return <li className="space-y-1 py-3">
    <div className="flex flex-wrap items-center gap-2">
      <Badge tone={resolved ? 'success' : 'warning'}>{labelOf(NOTE_RESOLUTIONS, note.resolution, 'Статус не указан')}</Badge>
      {textOf(note.id) && <span className="text-xs text-ash">{note.id}</span>}
    </div>
    <ClampText label="Замечание" text={textOf(note.issue) || 'не описано'}/>
    {textOf(note.resolution_reason) && <ClampText label={resolved ? 'Как решено' : 'Обоснование'} text={note.resolution_reason}/>}
  </li>
}

const NoteList = ({notes}) => <ul className={LIST}>{notes.map((note, index) => <Note key={index} note={note}/>)}</ul>

export function NewsFinalStage({payload, projectId}) {
  const result = payload.final_result, critique = payload.critique
  const publications = objectsOf(payload.decisions.publications)
  const notes = objectsOf(critique.notes)
  const resolved = notes.filter(note => note.resolution === 'resolved')
  const open = notes.filter(note => note.resolution !== 'resolved')
  return <NewsSources.Provider value={newsSourcesOf(payload.snapshot)}><StageSections
    result={<>
      <Facts rows={[queryRow(payload.brief)]}/>
      <p className="tabular-nums">Публикаций: {countOf(result.publication_count)} · Событий: {countOf(result.event_count)}</p>
      <Facts rows={[
        ['Файл результата', textOf(result.filename) || 'не указан'],
        ['Контрольная сумма', <ShortHash key="sha" value={result.sha256}/>],
      ]}/>
      <ResearchDownload projectId={projectId} file={result} label="Скачать результат"/>
    </>}
    basis={<>
      <Subsection title="События"><EventList events={payload.decisions.events}/></Subsection>
      <Subsection title="Решения по публикациям">
        <p className="tabular-nums">{decisionSummary(publications)}</p>
        {publications.length > 0 && <details>
          <summary className={DISCLOSURE}>Публикации ({publications.length})</summary>
          <PublicationList publications={publications}/>
        </details>}
      </Subsection>
      <Subsection title="Исправления по рецензии">
        <p className="tabular-nums">
          Цикл коррекции: {countOf(critique.correction_cycle)} · Замечаний рецензента: {payload.reviewer_findings.length}
        </p>
        {resolved.length ? <NoteList notes={resolved}/> : <Muted>Решённых замечаний нет</Muted>}
      </Subsection>
      <Subsection title="Оценка дат"><DateAssessments items={critique.date_assessments}/></Subsection>
    </>}
    limits={<>
      <Limitations items={payload.limitations}/>
      {notes.length > 0 && <Subsection title="Нерешённые замечания">
        {open.length ? <NoteList notes={open}/> : <Muted>Нерешённых замечаний нет</Muted>}
      </Subsection>}
    </>}
  /></NewsSources.Provider>
}
