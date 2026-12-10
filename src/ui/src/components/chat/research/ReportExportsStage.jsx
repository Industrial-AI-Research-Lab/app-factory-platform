import {isObject, isValueRef} from './researchStage.js'
import {FORMAT_STATUSES, TEMPLATE_NAMES, formatBytes, labelOf} from './researchLabels.js'
import {Badge} from '../../ui'
import {
  Facts, Limitations, Muted, ResearchDownload, ShortHash, StageSections, UNAVAILABLE, Unavailable, objectsOf, shortText, textOf,
} from './researchParts'

const STATUS_TONES = {ready: 'success', failed: 'warning'}

function errorText(error) {
  if (!isObject(error)) return 'Ошибка не описана'
  return textOf(error.message) || textOf(error.code) || 'Ошибка не описана'
}

function FormatFile({name, format, projectId}) {
  if (isValueRef(format) || isValueRef(format.attachment_id)) return <Unavailable/>
  if (format.status === 'failed') return <span className="break-words text-warning">{errorText(format.error)}</span>
  if (textOf(format.attachment_id)) return <ResearchDownload projectId={projectId} file={format} label={`Скачать ${name}`}/>
  return <span className="text-ash">Файл недоступен</span>
}

function FormatRow({name, format, projectId}) {
  const cell = 'py-2 pr-4 align-top'
  return <tr className="border-t border-hairline">
    <th scope="row" className={`${cell} font-medium text-ink`}>{name}</th>
    <td className={cell}><Badge tone={STATUS_TONES[format.status]}>{labelOf(FORMAT_STATUSES, format.status, 'не указан')}</Badge></td>
    <td className={cell}><FormatFile name={name} format={format} projectId={projectId}/></td>
    <td className={`${cell} whitespace-nowrap tabular-nums`}>{formatBytes(format.size_bytes)}</td>
    <td className="py-2 align-top"><ShortHash value={format.sha256}/></td>
  </tr>
}

function FormatTable({formats, projectId}) {
  if (!formats.length) return <Muted>Форматы не записаны</Muted>
  return <div className="overflow-x-auto">
    <table className="w-full min-w-[34rem] text-left text-sm">
      <thead><tr className="text-ash">
        {['Формат', 'Статус', 'Файл', 'Размер', 'Контрольная сумма'].map(title =>
          <th key={title} scope="col" className="py-2 pr-4 font-medium">{title}</th>)}
      </tr></thead>
      <tbody>{formats.map(([name, format]) =>
        <FormatRow key={name} name={name.toUpperCase()} format={format} projectId={projectId}/>)}</tbody>
    </table>
  </div>
}

function SourceArtifact({source, projectId}) {
  if (!textOf(source.attachment_id) && !isValueRef(source.attachment_id)) return <ShortHash value={source.sha256}/>
  const hash = textOf(source.sha256) || textOf(source.attachment_id)
  const name = textOf(source.filename) || textOf(source.role) || (hash ? shortText(hash) : 'файл')
  return <ResearchDownload projectId={projectId} file={source} label={`Скачать ${name}`}/>
}

export default function ReportExportsStage({payload, projectId}) {
  const formats = isValueRef(payload.formats) ? [] : Object.entries(payload.formats)
  const ready = formats.filter(([, format]) => format.status === 'ready').length
  const sources = objectsOf(payload.source_artifacts)
  const template = [labelOf(TEMPLATE_NAMES, payload.template.id, ''), textOf(payload.template.version) && `версия ${payload.template.version}`]
    .filter(Boolean).join(', ')
  return <StageSections
    result={<>
      <p>Шаблон: {template || 'не указан'}</p>
      <p className="tabular-nums">Готово форматов: {ready} из {formats.length}</p>
      {isValueRef(payload.formats) ? <Muted>Форматы: {UNAVAILABLE}</Muted> : <FormatTable formats={formats} projectId={projectId}/>}
    </>}
    basis={<Facts rows={[
      ['Контрольная сумма результата', <ShortHash key="result" value={payload.result_sha256}/>],
      ...(textOf(payload.collection_sha256) ? [['Контрольная сумма коллекции', <ShortHash key="collection" value={payload.collection_sha256}/>]] : []),
      ...(textOf(payload.ontology_sha256) ? [['Контрольная сумма онтологии', <ShortHash key="ontology" value={payload.ontology_sha256}/>]] : []),
      ...(textOf(payload.fact_graph_sha256) ? [['Контрольная сумма графа фактов', <ShortHash key="graph" value={payload.fact_graph_sha256}/>]] : []),
      ['Исходные артефакты', sources.length
        ? <span key="sources" className="inline-flex flex-wrap gap-x-3 gap-y-2">{sources.map((source, index) =>
          <SourceArtifact key={index} source={source} projectId={projectId}/>)}</span>
        : 'не записаны'],
    ]}/>}
    limits={<Limitations items={payload.limitations}/>}
  />
}
