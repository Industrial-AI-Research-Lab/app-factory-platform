import {COVERAGE_STATUSES, labelOf} from './researchLabels.js'
import {Collapsed, Limitations, StageSections, countOf, lengthOf, objectsOf} from './researchParts'
import {SourceCoverage, useSourceNames} from './KnowledgeStages'

function coverageSummary(sources) {
  const counts = new Map()
  for (const source of sources) {
    const status = typeof source.status === 'string' && source.status ? source.status : 'unknown'
    counts.set(status, (counts.get(status) || 0) + 1)
  }
  return [...counts].map(([status, count]) =>
    `${labelOf(COVERAGE_STATUSES, status, 'статус не указан').toLowerCase()}: ${count}`).join(' · ')
}

export default function KnowledgeExtractionStage({payload, projectId}) {
  const total = Number.isInteger(payload.manifest_total) && payload.manifest_total > 0 ? payload.manifest_total : 0
  const done = lengthOf(payload.processed)
  const batches = objectsOf(payload.batches)
  const facts = batches.reduce((sum, batch) => sum + (Number.isInteger(batch.fact_count) ? batch.fact_count : 0), 0)
  const share = total ? Math.min(100, Math.max(0, Math.round(done / total * 100))) : 0
  const sources = objectsOf(payload.source_coverage)
  const names = {nameOf: useSourceNames(payload), projectId}
  return <StageSections
    result={<>
      <p className="tabular-nums">Обработано {done} из {total} книг · проход {countOf(payload.pass_index)}</p>
      <div className="h-2 w-full overflow-hidden rounded bg-mist" role="progressbar"
        aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(done, total)}>
        <div className="h-full rounded bg-info" style={{width: `${share}%`}}/>
      </div>
      <p className="tabular-nums">Осталось: {Math.max(total - done, 0)}</p>
      <p className="tabular-nums">Пакетов фактов: {batches.length} · фактов: {facts}</p>
      {sources.length > 0 && <p className="tabular-nums">По книгам — {coverageSummary(sources)}</p>}
    </>}
    basis={payload.source_coverage === undefined
      ? <SourceCoverage coverage={payload.source_coverage} names={names}/>
      : <Collapsed summary="Покрытие по книгам" count={sources.length}>
          <SourceCoverage coverage={payload.source_coverage} names={names}/>
        </Collapsed>}
    limits={<Limitations items={payload.limitations}/>}
  />
}
