import {isObject} from './researchStage.js'
import {
  Facts, LIST, Limitations, Muted, ResearchDownload, ShortHash, StageSections, Subsection, TextList,
  countOf, objectsOf, textOf,
} from './researchParts'
import {gapText} from './CalculatorProposal'


function proposalSpec(proposal) {
  return isObject(proposal?.spec) ? proposal.spec : {}
}

function proposalLine(proposal) {
  const spec = proposalSpec(proposal)
  return `${textOf(spec.title) || 'без названия'} — ${textOf(spec.formula) || 'без формулы'}`
}

function proposalBasisLine(proposal) {
  const spec = proposalSpec(proposal)
  const inputs = objectsOf(spec.inputs)
  const fromCollection = inputs.filter(input => input.source === 'collection').length
  const fromUser = inputs.filter(input => input.source === 'user').length
  const evidenceCount = objectsOf(proposal?.evidence).length
  return `${textOf(spec.title) || 'без названия'}: входов из коллекции: ${fromCollection} · пользовательских: ${fromUser} · доказательных строк: ${evidenceCount}`
}

export function CalculatorProposalsStage({payload}) {
  const proposals = objectsOf(payload.proposals)
  const gaps = objectsOf(payload.gaps)
  return <StageSections
    result={<>
      <p className="tabular-nums">Предложено калькуляторов: {proposals.length} · кандидатов без данных: {gaps.length}</p>
      <TextList items={proposals.map(proposalLine)} empty="Калькуляторы не предложены"/>
    </>}
    basis={<>
      {proposals.length > 0 && <Subsection title="Входы и доказательства">
        <TextList items={proposals.map(proposalBasisLine)} empty="Калькуляторы не предложены"/>
      </Subsection>}
      <Subsection title="Кандидаты без данных">
        <TextList items={gaps.map(gapText)} empty="Все кандидаты обеспечены данными"/>
      </Subsection>
    </>}
    limits={<Limitations items={payload.limitations}/>}
  />
}

function rowCountsLine(rowCounts) {
  if (!isObject(rowCounts)) return 'не указано'
  const keys = Object.keys(rowCounts)
  if (!keys.length) return 'не указано'
  return keys.map(key => `${key}: ${countOf(rowCounts[key])}`).join(', ')
}

function rejectedLine(item) {
  const id = textOf(item?.calculator_id) || 'не указано'
  const code = textOf(item?.code) || 'не указано'
  const message = textOf(item?.message) || 'не указано'
  return `${id}: ${code} — ${message}`
}

export function CalculatorsBuiltStage({payload, projectId}) {
  const calculators = objectsOf(payload.calculators)
  const rejected = objectsOf(payload.rejected)
  return <StageSections
    result={<>
      <p className="tabular-nums">Собрано калькуляторов: {calculators.length} · отклонено: {rejected.length}</p>
      {calculators.length
        ? <ul className={LIST}>{calculators.map((calculator, index) => <li key={textOf(calculator.calculator_id) || index} className="space-y-2 py-3">
            <Facts rows={[
              ['Файл', textOf(calculator.filename) || 'не указан'],
              ['Контрольная сумма', <ShortHash key="sha" value={calculator.sha256}/>],
              ['Строк по входам', rowCountsLine(calculator.row_counts)],
              ['Образцов', countOf(calculator.sample_count)],
            ]}/>
            <ResearchDownload projectId={projectId} file={calculator} label="Скачать бандл"/>
          </li>)}</ul>
        : <Muted>Калькуляторы не собраны</Muted>}
    </>}
    limits={<>
      <Subsection title="Отклонённые калькуляторы">
        <TextList items={rejected.map(rejectedLine)} empty="Отклонённых калькуляторов нет"/>
      </Subsection>
      <Limitations items={payload.limitations}/>
    </>}
  />
}
