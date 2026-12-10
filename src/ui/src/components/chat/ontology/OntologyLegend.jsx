import {palette} from '../../../theme/palette'

export const KIND_STYLES = {
  entity: {background: palette.paper, borderRadius: 8},
  observation: {background: palette['info-soft'], borderRadius: 20},
}
const EDGE_COLOR = palette.ash

function Mark({kind}) {
  return <span aria-hidden="true" className="inline-block h-3.5 w-6 shrink-0 border border-ash" style={KIND_STYLES[kind]}/>
}

function Arrow({dashed = false}) {
  return <svg aria-hidden="true" width="28" height="10" viewBox="0 0 28 10" className="shrink-0">
    <line x1="1" y1="5" x2="21" y2="5" stroke={EDGE_COLOR} strokeWidth="2" strokeDasharray={dashed ? '5 5' : undefined}/>
    <path d="M21 1 L27 5 L21 9 Z" fill={EDGE_COLOR}/>
  </svg>
}

const ITEMS = [
  ['Тип сущности', <Mark key="entity" kind="entity"/>],
  ['Тип наблюдения', <Mark key="observation" kind="observation"/>],
  ['Связь между сущностями', <Arrow key="relation"/>],
  ['Наблюдение о сущности', <Arrow key="observation-edge" dashed/>],
]

export default function OntologyLegend() {
  return <ul aria-label="Легенда графа" className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ash">
    {ITEMS.map(([text, mark]) => <li key={text} className="flex items-center gap-2">{mark}{text}</li>)}
  </ul>
}
