import {useMemo, useState} from 'react'
import {ReactFlow, Background, Controls, MarkerType, BaseEdge, EdgeLabelRenderer} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {Field, Input, Select} from '../../ui'
import {palette} from '../../../theme/palette'
import {buildOntologyGraph, ontologyElements, selectCoverage} from './ontologyGraphData.js'
import OntologyInspector from './OntologyInspector'
import OntologyLegend, {KIND_STYLES} from './OntologyLegend'
import {schemaLabels, typeCaption} from './ontologyLabels.js'

function RelationEdge({id, sourceX, sourceY, targetX, targetY, markerEnd, style, label, data, type}) {
  const offset = data?.offset || 0
  const midX = (sourceX + targetX) / 2
  const midY = (sourceY + targetY) / 2
  const loop = type === 'selfLoop'
  const height = data?.loopHeight || 120
  const path = loop
    ? `M ${sourceX},${sourceY} C ${sourceX + 120},${sourceY - height} ${targetX - 120},${targetY - height} ${targetX},${targetY}`
    : `M ${sourceX},${sourceY} C ${midX},${sourceY + offset} ${midX},${targetY + offset} ${targetX},${targetY}`
  return <><BaseEdge id={id} path={path} markerEnd={markerEnd} style={style}/>
    <EdgeLabelRenderer><span className="absolute text-xs bg-paper text-ink px-1 pointer-events-none"
      style={{transform: `translate(-50%, -50%) translate(${midX}px,${loop ? midY - height * .75 : midY + offset * .75}px)`}}>{label}</span></EdgeLabelRenderer></>
}
const edgeTypes = {selfLoop: RelationEdge, relation: RelationEdge}

export default function OntologyGraph({document, selected, onSelect, onRequestChange, editable, initialQuestion = ''}) {
  const [query, setQuery] = useState(''), [question, setQuestion] = useState(initialQuestion)
  const [positions, setPositions] = useState({})
  const elements = useMemo(() => ontologyElements(document), [document])
  const graph = useMemo(() => buildOntologyGraph(document), [document])
  const labels = useMemo(() => schemaLabels(document), [document])
  const coverage = selectCoverage(document, question)
  const selectedKey = selected ? `${selected.kind}:${selected.id}` : ''
  const focus = new Set(coverage.nodeIds)
  if (selectedKey && !question) {
    focus.add(selectedKey)
    graph.edges.filter(e => e.source === selectedKey || e.target === selectedKey || e.id === selectedKey)
      .forEach(e => { focus.add(e.source); focus.add(e.target) })
  }
  const matches = elements.filter(e => `${e.label} ${e.id}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
  const byKey = new Map(elements.map(e => [`${e.kind}:${e.id}`, e]))
  const nodes = graph.nodes.map(n => ({...n, position: positions[n.id] || n.position,
    selected: n.id === selectedKey, style: {...KIND_STYLES[n.data.kind],
      color: palette.ink, borderColor: focus.has(n.id) ? palette.ink : palette.ash,
      borderWidth: focus.has(n.id) ? 2 : 1,
      opacity: focus.size && !focus.has(n.id) ? 0.4 : 1, width: 195},
    data: {...n.data, label: <>
      <span className="block">{n.data.kind === 'observation' ? 'Наблюдение: ' : ''}{n.data.label}</span>
      <span className="mt-1 block text-xs text-ash">{typeCaption(byKey.get(n.id))}</span>
    </>}}))
  const edges = graph.edges.map(e => ({...e, markerEnd: {type: MarkerType.ArrowClosed, color: palette.ash},
    selected: e.id === selectedKey, style: {...e.style, stroke: coverage.edgeIds.includes(e.id) ? palette.info : palette.ash, strokeWidth: 2},
    labelStyle: {fill: palette.ink}, labelBgStyle: {fill: palette.paper}}))
  function choose(kind, id) { onSelect(elements.find(e => e.kind === kind && e.id === id)) }
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Поиск по названию или ID"><Input value={query} onChange={e => setQuery(e.target.value)}/></Field>
      <Field label="Элементы схемы для вопроса" helper="Привязки не доказывают полноту ответа.">
        <Select value={question} onChange={e => {setQuestion(e.target.value); onSelect(null)}}>
          <option value="">Все элементы</option>{document.coverage.map(c => <option key={c.question_id} value={c.question_id}>{c.question_id}</option>)}
        </Select>
      </Field>
    </div>
    <ul className="flex max-h-40 flex-wrap gap-1 overflow-y-auto" aria-label="Элементы онтологии">{matches.map(e =>
      <li key={`${e.kind}:${e.id}`}><button type="button" aria-pressed={selected?.id === e.id} onClick={() => choose(e.kind, e.id)}
        className="rounded border border-hairline px-2 py-1 text-xs text-ink hover:bg-mist-soft aria-[pressed=true]:bg-mist">{e.label}</button></li>)}</ul>
    {!matches.length && <p className="text-sm text-ash">Ничего не найдено</p>}
    <div className="h-[440px] overflow-hidden rounded-lg border border-hairline" aria-label="Граф онтологии">
      <ReactFlow nodes={nodes} edges={edges} edgeTypes={edgeTypes} fitView minZoom={0.15} maxZoom={2}
        nodesConnectable={false} deleteKeyCode={null}
        onNodeDragStop={(_, node) => setPositions(prev => ({...prev, [node.id]: node.position}))}
        onNodeClick={(_, node) => choose(node.data.kind, node.id.slice(node.id.indexOf(':') + 1))}
        onEdgeClick={(_, edge) => choose(edge.id.startsWith('relation:') ? 'relation' : 'observation', edge.id.slice(edge.id.indexOf(':') + 1))}>
        <Background color={palette.mist}/><Controls showInteractive={false}/>
      </ReactFlow>
    </div>
    <OntologyLegend/>
    <div className="border-t border-hairline pt-4">
      <OntologyInspector element={selected || elements.find(e => coverage.nodeIds.includes(`${e.kind}:${e.id}`))}
        labels={labels} highlighted={coverage.propertyIds} editable={editable} onRequestChange={onRequestChange}/>
    </div>
  </div>
}
