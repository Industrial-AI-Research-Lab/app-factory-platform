import {ClampText, DISCLOSURE, Facts, ShortHash, StageSections, countOf, objectsOf, textOf} from './researchParts'
import {SourceRefs, useSourceNames} from './KnowledgeStages'

function QueryTable({query}) {
  const columns = Array.isArray(query.columns) ? query.columns.filter(c => typeof c === 'string') : []
  const rows = objectsOf(query.rows)
  return <div className="space-y-2">
    <p className="tabular-nums text-ash">
      Строк: {countOf(query.row_count)}{query.truncated === true ? ` · показаны первые ${rows.length}` : ''}
    </p>
    {rows.length > 0 && <div className="overflow-x-auto"><table className="min-w-full text-xs"><thead><tr>{columns.map(c => <th key={c} className="px-2 py-1 text-left text-ash">{c}</th>)}</tr></thead>
      <tbody>{rows.map((row, i) => <tr key={i}>{columns.map(c => <td key={c} className="px-2 py-1 align-top break-words">{row[c] === null || row[c] === undefined ? '—' : String(row[c])}</td>)}</tr>)}</tbody></table></div>}
    {textOf(query.sql) && <details><summary className={DISCLOSURE}>SQL-запрос</summary><pre className="mt-2 overflow-x-auto rounded-lg border border-hairline bg-canvas p-3 text-xs text-graphite">{query.sql}</pre></details>}
  </div>
}

export default function KnowledgeFollowupStage({payload, projectId}) {
  const names = {nameOf: useSourceNames(payload), projectId}
  const queries = objectsOf(payload.queries)
  return <StageSections
    result={<>
      <p className="break-words font-medium text-ink">{payload.question}</p>
      <ClampText text={payload.answer}/>
      <Facts rows={[['Коллекция', <ShortHash key="sha" value={payload.collection_sha256}/>], ['Индекс', 'переиспользован, без пересборки']]}/>
    </>}
    basis={queries.map((query, index) => <div key={index} className="space-y-2 py-2"><QueryTable query={query}/><SourceRefs refs={query.source_refs} names={names}/></div>)}
    limits={<p className="text-ash">Ответ построен только по сохранённой коллекции; в таблицах показаны первые строки каждого запроса, «Строк» — сколько строк вернул запрос с учётом лимита инструмента.</p>}
  />
}
