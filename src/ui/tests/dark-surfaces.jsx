import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { ReactFlow } from '@xyflow/react'
import '../src/theme/reactFlow.css'
import '../src/index.css'
import ConditionalEdge from '../src/components/workflow/ConditionalEdge'
import TraceTab from '../src/components/monitor/TraceTab'
import WorkflowTab from '../src/components/monitor/WorkflowTab'
import A2AConfigurations from '../src/pages/A2AConfigurations'
import { AuthProvider } from '../src/hooks/useAuth'
import { PreferencesProvider, usePreferences } from '../src/preferences/PreferencesProvider'
import { contrastRatio } from '../src/theme/contrast'

const conditions = ['approved', 'rejected', 'default', 'selected']
const appearances = { light: 'Light appearance', dark: 'Dark appearance', warm: 'Warm appearance' }
const edgeTypes = { conditionalEdge: ConditionalEdge }
const nodes = conditions.flatMap((condition, index) => ['start', 'end'].map((side, column) => ({
  id: `${condition}-${side}`, data: { label: side }, position: { x: 30 + column * 190, y: index * 95 + 15 },
})))
const edges = conditions.map(condition => ({
  id: condition, source: `${condition}-start`, target: `${condition}-end`, type: 'conditionalEdge',
  selected: condition === 'selected', data: { condition: condition === 'selected' ? 'approved' : condition },
}))
const trace = {
  nodes: [{ id: 'input', type: 'input' }, { id: 'agent', type: 'agent_attempt', parent_id: 'input' }],
  edges: [{ id: 'contains', type: 'contains', source: 'input', target: 'agent' }],
}
const project = { project_id: 'dark-fixture', current_phase: 'Research', status: 'running' }
const projectWorkflow = { state: 'found', workflow: {
  id: 'workflow', name: 'Research workflow',
  nodes: [{ id: 'start', type: 'start' }, { id: 'phase', type: 'phase', phase_label: 'Research' }, { id: 'end', type: 'end' }],
  edges: [{ from: 'start', to: 'phase' }, { from: 'phase', to: 'end' }],
} }
window.fetch = async input => {
  const path = String(input)
  if (path.includes('execution-trace')) return Response.json(trace)
  if (path.endsWith('/workflow')) return Response.json(projectWorkflow)
  return Response.json([{ _id: 'registry', name: 'Research agent', endpoint_url: 'https://example.test', enabled: true }])
}

function Surfaces() {
  const { setLocale, setTheme } = usePreferences()
  return <>
    {Object.entries(appearances).map(([theme, label]) => <button key={theme} onClick={() => setTheme(theme)}>{label}</button>)}
    <button onClick={() => setLocale('ru')}>Русский</button>
    <button onClick={() => setLocale('zh-Hans')}>简体中文</button>
    <section aria-label="Conditional workflow" className="bg-mist-soft h-[420px]">
      <ReactFlow defaultNodes={nodes} defaultEdges={edges} edgeTypes={edgeTypes} />
    </section>
    <section aria-label="Trace"><TraceTab projectId="dark-fixture" /></section>
    <section aria-label="Project workflow"><WorkflowTab project={project} /></section>
    <A2AConfigurations />
  </>
}

function rgbAsHex(value) {
  return '#' + value.match(/\d+/g).slice(0, 3).map(channel => Number(channel).toString(16).padStart(2, '0')).join('')
}

function checkContrast(foreground, background, minimum, name) {
  const ratio = contrastRatio(rgbAsHex(foreground), rgbAsHex(background))
  if (ratio < minimum) throw new Error(`${name} contrast ${ratio.toFixed(2)}:1 is below ${minimum}:1`)
}

async function waitFor(select, detail) {
  const deadline = performance.now() + 6000
  let value
  while (!(value = select())) {
    if (performance.now() > deadline) throw new Error(detail)
    await new Promise(resolve => requestAnimationFrame(resolve))
  }
  return value
}

const button = label => [...document.querySelectorAll('button')].find(node => node.textContent.trim() === label)
const style = getComputedStyle

async function verify() {
  localStorage.removeItem('appfactory:guest-preferences')
  localStorage.setItem('appfactory:guest-preferences:locale', 'en')
  createRoot(document.getElementById('root')).render(
    <MemoryRouter><AuthProvider><PreferencesProvider><Surfaces /></PreferencesProvider></AuthProvider></MemoryRouter>,
  )
  const workflow = await waitFor(() => document.querySelector('[aria-label="Conditional workflow"] #selected')?.closest('section'), 'Workflow edges did not load')
  const traceSection = document.querySelector('section[aria-label="Trace"]')
  await waitFor(() => traceSection.querySelector('.react-flow__edge-text'), 'Trace edges did not load')
  const minimapNode = await waitFor(() => traceSection.querySelector('.react-flow__minimap-node'), 'The trace minimap did not draw its nodes')
  const projectFlow = await waitFor(() => document.querySelector('[aria-label="Project workflow"] .react-flow__edge-path')?.closest('.react-flow'), 'The project workflow did not load')
  const heading = await waitFor(() => [...document.querySelectorAll('h2')].find(node => node.textContent === 'A2A Server Registry'), 'A2A did not load')
  const originalSelectedEdge = workflow.querySelector('#selected')
  const zoomIn = traceSection.querySelector('.react-flow__controls-zoomin')
  const viewport = traceSection.querySelector('.react-flow__viewport')
  const originalTransform = viewport.style.transform
  zoomIn.click()
  await waitFor(() => viewport.style.transform !== originalTransform, 'Trace zoom did not change the viewport')
  await Promise.all(viewport.getAnimations().map(animation => animation.finished))
  const zoomedTransform = viewport.style.transform
  const failures = []
  const check = (...args) => {
    try { checkContrast(...args) } catch (error) { failures.push(error.message) }
  }
  button('Add A2A Server').click()
  const input = await waitFor(() => document.querySelector('input[placeholder="Auto-filled from the agent card — edit to set your own label"]'), 'A2A form did not open')
  const formBounds = input.closest('form').getBoundingClientRect()
  if (formBounds.left < 0 || formBounds.right > innerWidth) failures.push('The A2A form extends beyond the viewport')
  const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  valueSetter.call(input, 'Unsaved A2A name')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  const canvases = new Set()
  for (const [theme, control] of Object.entries(appearances)) {
    button(control).click()
    await waitFor(() => document.documentElement.dataset.theme === theme, `${theme} palette did not apply`)
    const paths = conditions.map(id => workflow.querySelector(`#${id}`))
    await Promise.all(paths.flatMap(path => {
      style(path).getPropertyValue('stroke')
      return path.getAnimations().map(animation => animation.finished)
    }))
    for (const id of conditions) {
      check(style(workflow.querySelector(`#${id}`)).stroke, style(workflow).backgroundColor, 3, `${theme} ${id} workflow edge`)
    }
    for (const label of workflow.querySelectorAll('.react-flow__edgelabel-renderer span')) {
      check(style(label).color, style(label).backgroundColor, 4.5, `${theme} ${label.textContent} workflow edge label`)
    }
    const path = traceSection.querySelector('.react-flow__edge-path')
    const label = traceSection.querySelector('.react-flow__edge-text')
    const labelFill = traceSection.querySelector('.react-flow__edge-textbg')
    const marker = [...traceSection.querySelectorAll('marker')].find(node => path.getAttribute('marker-end')?.includes(`#${node.id}`))
    const canvas = style(traceSection.querySelector('.react-flow')).backgroundColor
    canvases.add(canvas)
    check(style(path).stroke, canvas, 3, `${theme} trace edge`)
    check(style(marker.firstElementChild).fill, canvas, 3, `${theme} trace arrow`)
    check(style(label).fill, style(labelFill).fill, 4.5, `${theme} trace label`)
    const traceNode = traceSection.querySelector('.react-flow__node [aria-label]')
    check(style(traceNode).color, style(traceNode).backgroundColor, 4.5, `${theme} trace node`)
    check(style(zoomIn).color, style(zoomIn).backgroundColor, 3, `${theme} trace control icon`)
    check(style(zoomIn.parentElement).borderColor, canvas, 3, `${theme} trace controls boundary`)
    const minimap = traceSection.querySelector('.react-flow__minimap')
    check(style(minimapNode).fill, style(minimap).backgroundColor, 3, `${theme} trace minimap node`)
    if (traceSection.querySelector('.react-flow__viewport') !== viewport || viewport.style.transform !== zoomedTransform) {
      failures.push(`${theme} changed the trace viewport`)
    }
    const projectPath = await waitFor(() => projectFlow.querySelector('.react-flow__edge-path'), `${theme} project workflow edge disappeared`)
    const projectMarker = [...projectFlow.querySelectorAll('marker')].find(node => projectPath.getAttribute('marker-end')?.includes(`#${node.id}`))
    check(style(projectPath).stroke, style(projectFlow).backgroundColor, 3, `${theme} project workflow edge`)
    check(style(projectMarker.firstElementChild).fill, style(projectFlow).backgroundColor, 3, `${theme} project workflow arrow`)
    check(style(heading).color, style(document.documentElement).backgroundColor, 4.5, `${theme} A2A heading`)
    const cell = document.querySelector('td')
    check(style(cell).color, style(cell.closest('table')).backgroundColor, 4.5, `${theme} A2A table`)
    const danger = button('Delete')
    check(style(danger).color, style(danger).backgroundColor, 4.5, `${theme} A2A delete button`)
    check(style(input).borderColor, style(input).backgroundColor, 3, `${theme} A2A field boundary`)
    check(getComputedStyle(input, '::placeholder').color, style(input).backgroundColor, 4.5, `${theme} A2A placeholder`)
    if (input.value !== 'Unsaved A2A name' || !input.isConnected) failures.push(`${theme} lost the unsaved A2A input`)
    const paper = style(document.documentElement).getPropertyValue('--color-paper')
    if (rgbAsHex(style(input).backgroundColor) !== rgbAsHex(paper)) failures.push(`${theme} A2A input did not use Paper`)
    if (rgbAsHex(style(cell.closest('table')).backgroundColor) !== rgbAsHex(paper)) failures.push(`${theme} A2A table did not use Paper`)
  }
  if (canvases.size !== Object.keys(appearances).length) failures.push('The trace canvas did not render a distinct surface for each palette')
  if (workflow.querySelector('#selected') !== originalSelectedEdge) failures.push('Switching theme remounted the selected workflow edge')
  if (failures.length) throw new Error(failures.join('; '))
  button('Русский').click()
  await waitFor(() => zoomIn?.getAttribute('aria-label') === 'Увеличить масштаб', 'Russian graph zoom label did not apply')
  await checkLocalizedRegistry('Реестр серверов A2A')
  button('简体中文').click()
  await waitFor(() => zoomIn?.getAttribute('aria-label') === '放大', 'Chinese graph zoom label did not apply')
  await checkLocalizedRegistry('A2A 服务器注册表')
  if (traceSection.querySelector('.react-flow__viewport') !== viewport) throw new Error('Switching language remounted the trace viewport')
  document.getElementById('result').textContent = 'PASS: graph strokes, arrows, labels and A2A surfaces in all three appearances, and localized graph controls'

  async function checkLocalizedRegistry(title) {
    await waitFor(() => heading.textContent === title, `The registry did not show ${title}`)
    for (const [appearance, control] of Object.entries(appearances)) {
      button(control).click()
      await waitFor(() => document.documentElement.dataset.theme === appearance, `${appearance} palette did not apply`)
      checkContrast(style(heading).color, style(document.documentElement).backgroundColor, 3, `${appearance} ${title}`)
      if (!input.isConnected || input.value !== 'Unsaved A2A name') throw new Error(`${appearance} ${title} lost the draft`)
    }
  }
}

verify().catch(error => { document.getElementById('result').textContent = `FAIL: ${error.message}` })
