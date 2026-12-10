import {isObject} from './researchStage.js'
import {plural} from './researchLabels.js'
import {Limitations, Muted, ResearchDownload, StageSections, lengthOf, textOf} from './researchParts'

function reachedResults(payload) {
  const reached = []
  if (isObject(payload.brief))
    reached.push(textOf(payload.brief.query)
      ? `Постановка исследования получена: «${payload.brief.query}»` : 'Постановка исследования получена')
  if (isObject(payload.snapshot)) {
    const sources = payload.snapshot.source_ids
    reached.push(Array.isArray(sources)
      ? `Снимок источников сохранён: ${sources.length} ${plural(sources.length, 'источник', 'источника', 'источников')}`
      : 'Снимок источников сохранён')
  }
  if (isObject(payload.decisions))
    reached.push(`Решения подготовлены: публикаций ${lengthOf(payload.decisions.publications)}, событий ${lengthOf(payload.decisions.events)}`)
  if (Array.isArray(payload.findings)) reached.push(`Замечаний рецензии: ${payload.findings.length}`)
  if (isObject(payload.collection)) reached.push('Коллекция сохранена')
  if (Array.isArray(payload.answers)) reached.push(`Ответов: ${payload.answers.length}`)
  if (isObject(payload.formats)) reached.push(`Форматов отчёта в ответе: ${Object.keys(payload.formats).length}`)
  return reached
}

export default function StageFailure({payload, projectId}) {
  const reached = reachedResults(payload)
  const report = isObject(payload.task_report) ? payload.task_report : null
  const reason = report ? report.code : payload.reason
  return <StageSections
    result={<>
      {reached.length
        ? <ul className="list-disc space-y-1 pl-5 marker:text-ash">{reached.map(item => <li key={item} className="break-words">{item}</li>)}</ul>
        : <Muted>Промежуточные результаты в сообщении не записаны</Muted>}
      {isObject(payload.snapshot) && <ResearchDownload projectId={projectId} file={payload.snapshot} label="Скачать снимок источников"/>}
    </>}
    basis={<>
      {report && <p className="break-words">{report.message}</p>}
      {textOf(reason)
        ? <p>Код причины: <code className="break-all text-ink">{reason}</code></p>
        : <Muted>Код причины не записан</Muted>}
    </>}
    limits={<Limitations items={payload.limitations}/>}
  />
}
