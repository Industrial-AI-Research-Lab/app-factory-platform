import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import WorkflowEditor from '../src/pages/WorkflowEditor'
import ProtectedRoute from '../src/components/ProtectedRoute'
import { AuthProvider } from '../src/hooks/useAuth'
import { PreferencesProvider, usePreferences } from '../src/preferences/PreferencesProvider'
import { installFakeBackend, records, requests, writes } from './workflow-picker-search.backend.js'
import { checkClone, checkDagFailures, checkOperationFailures, checkWorkflowControls } from './workflow-system-edit.checks.js'
import { checkCompletionDetailContrast, checkEditorLanguage, checkEditorLineEndings, checkJsonDiagnostics } from './workflow-system-edit.monaco.js'
import '../src/index.css'
const result = document.getElementById('result')
Object.defineProperty(navigator, 'languages', { configurable: true, value: ['en-US'] })
const system = records.find(w => w.tenant_id === '__system__' && w.name === 'hitltest_uo2a')
// Example prompts and the read chip lists render only when set; set them so the disabled-controls checks reach them.
Object.assign(system, { prompts: [{ name: 'Smoke', text: 'Run the smoke check' }], default_reads: ['requirements'] })
system.nodes.find(n => n.id === 'plan').reads = ['requirements']
const confirms = []
const notices = []
let refuseOperation = null
let rejectedDag = null
window.addEventListener('app-notify', event => notices.push(event.detail))
installFakeBackend()
const pickerFetch = window.fetch
window.fetch = (input, options = {}) => {
  const { pathname } = new URL(typeof input === 'string' ? input : input.url, location.origin)
  if (pathname === '/api/auth/me') {
    return pickerFetch(input, options).then(response => response.json()).then(user => Response.json({
      ...user,
      preferences: { locale: null, theme: 'light', version: 0 },
      preferences_write_enabled: false,
    }))
  }
  if (pathname.endsWith('/openapi.json')) {
    return Promise.resolve(Response.json({ components: { schemas: { WorkflowNode: { type: 'object' } } } }))
  }
  if (pathname.endsWith('/workflows/missing')) return Promise.resolve(Response.json({}, { status: 404 }))
  if (pathname.endsWith('/projects/meta')) return Promise.resolve(Response.json({ by_status: { completed: 3, running: 2 } }))
  if (options.method && options.method === refuseOperation) {
    const detail = options.method === 'DELETE' ? { code: 'workflow_in_use' } : 'AppFactory failure details'
    return Promise.resolve(Response.json({ detail }, { status: 409 }))
  }
  if (rejectedDag && ['PUT', 'POST'].includes(options.method) && pathname.startsWith('/api/configurations/workflows/')) {
    const { edges } = JSON.parse(options.body)
    if (edges.some(edge => edge.from === 'plan' && edge.to === 'plan')) {
      return Promise.resolve(Response.json({ detail: {
        message: 'Invalid workflow DAG', errors: [rejectedDag],
      } }, { status: 422 }))
    }
  }
  if (options.method === 'POST' && pathname.endsWith('/workflows/')) {
    const { name, ...payload } = JSON.parse(options.body)
    const copy = { ...payload, name: 'wire_slug', display_name: name, tenant_id: '__system__' }
    records.push(copy)
    return Promise.resolve(Response.json(copy))
  }
  const id = options.method === 'DELETE' && pathname.match(/^\/api\/configurations\/workflows\/([^/]+)$/)?.[1]
  const index = id ? records.findIndex(w => w.id === id) : -1
  if (index < 0) return pickerFetch(input, options)
  writes.push(`DELETE ${id}`)
  records.splice(index, 1)
  return Promise.resolve(new Response(null, { status: 204 }))
}
window.confirm = message => {
  confirms.push(message)
  return true
}
function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function waitFor(predicate, message) {
  const deadline = performance.now() + 6000
  while (!predicate()) {
    if (performance.now() > deadline) throw new Error(message)
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

async function setBrowserLocale(language, locale) {
  Object.defineProperty(navigator, 'languages', { configurable: true, value: [language] })
  window.dispatchEvent(new Event('languagechange'))
  await waitFor(() => document.documentElement.lang === locale, `The document did not switch to ${locale}`)
}

function AppearanceChoices() {
  const { setTheme } = usePreferences()
  return <div hidden>
    <button id="choose-light" onClick={() => setTheme('light')}>Light</button>
    <button id="choose-dark" onClick={() => setTheme('dark')}>Dark</button>
    <button id="choose-warm" onClick={() => setTheme('warm')}>Warm</button>
  </div>
}

async function setAppearance(appearance) {
  document.getElementById(`choose-${appearance}`).click()
  await waitFor(() => document.documentElement.dataset.theme === appearance, `The document did not switch to ${appearance}`)
}
const settle = () => new Promise(resolve => setTimeout(resolve, 30))
const $ = (selector, scope = document) => scope.querySelector(selector)
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)]
const trigger = () => $('button[aria-haspopup="listbox"]')
const search = () => $('input[role="combobox"]')
const button = (text, scope) => $$('button', scope).find(b => (b.getAttribute('aria-label') || b.textContent.trim()) === text)
const node = id => $(`.react-flow__node[data-id="${id}"]`)
const editorFrame = () => $('iframe[src^="/monaco.html"]')
const editor = () => editorFrame()?.contentWindow?.monaco?.editor.getEditors().find(instance => instance.getModel()?.uri.path === '/main')
const edgeCount = () => $$('.react-flow__edge').length
const panel = () => $$('h3').find(h => h.textContent === 'Node Properties')?.closest('.h-full')
const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
const putCount = () => writes.filter(w => w === `PUT ${system.id}`).length
// The canvas zoom buttons are left out: React Flow disables them at its zoom limits, whoever owns the workflow.
const disabledControls = scope => $$('input, textarea, select, button', scope)
  .filter(el => el.disabled && !el.closest('.react-flow__controls'))
  .map(el => el.placeholder || el.textContent.trim() || el.title || el.tagName)

async function type(input, value) {
  setValue.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await settle()
}

function pointerAt(el, dx = 0) {
  const box = el.getBoundingClientRect()
  return { bubbles: true, cancelable: true, view: window, button: 0, clientX: box.x + box.width / 2 + dx, clientY: box.y + box.height / 2 }
}

async function save(step) {
  const puts = putCount()
  assert(!button('Save').disabled, `${step}: Save is disabled`)
  button('Save').click()
  await waitFor(() => putCount() === puts + 1 && !trigger().textContent.includes('*'), `${step}: Save sent no PUT for the system workflow`)
  assert(notices.at(-1)?.title === `Saved: "${system.display_name}"`, `${step}: the toast did not name the saved workflow`)
}

async function openSystemWorkflow() {
  await waitFor(() => trigger()?.textContent.includes('Build Workflow'), 'Root default list did not load')
  $('button[title="Tenants whose workflows are listed"]').click()
  await waitFor(() => $$('label').some(l => l.textContent.trim() === 'All tenants'), 'Tenant picker did not open')
  $$('label').find(l => l.textContent.trim() === 'All tenants').querySelector('input').click()
  await waitFor(() => requests.some(r => r.includes('all_tenants=true')), 'All tenants were not requested')
  $('button[title="Tenants whose workflows are listed"]').click()
  trigger().click()
  await waitFor(() => search(), 'The workflow list did not open')
  await type(search(), 'HITLTest')
  await waitFor(() => $(`[role="option"][data-workflow-id="${system.id}"]`), 'The system workflow is not in the list')
  search().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  await waitFor(() => !search() && trigger().textContent.includes('HITLTest'), 'The system workflow did not open')
  assert(trigger().textContent.includes('system'), 'The open HITLTest is not the system one')
}

async function showPrompts(open) {
  const toggle = $$('button[aria-expanded]').find(b => b.textContent.includes('Example prompts'))
  if (toggle.getAttribute('aria-expanded') !== String(open)) toggle.click()
  await waitFor(() => Boolean(button('Add prompt')) === open, `Example prompts: the section did not ${open ? 'open' : 'close'}`)
}

async function renameAndSave() {
  await showPrompts(true)
  const blocked = disabledControls(document)
  assert(blocked.length === 0, 'Workflow fields: controls are disabled on a system workflow: ' + blocked.join(', '))
  assert($('input[placeholder="Name"]'), 'Workflow fields: example prompts are hidden on a system workflow')
  await showPrompts(false)
  await type($('input[placeholder="Workflow name"]'), 'HITLTest by root')
  await waitFor(() => trigger().textContent.includes('*'), 'Workflow fields: renaming did not mark the workflow edited')
  await save('Workflow fields')
  assert(system.display_name === 'HITLTest by root', 'Workflow fields: the stored name is ' + system.display_name)
}

async function editNodeInPanel() {
  const plan = node('plan')
  plan.dispatchEvent(new MouseEvent('mousedown', pointerAt(plan)))
  window.dispatchEvent(new MouseEvent('mouseup', pointerAt(plan)))
  plan.dispatchEvent(new MouseEvent('click', pointerAt(plan)))
  await waitFor(() => panel(), 'Node panel: clicking a node did not open its panel')
  button('Advanced', panel()).click()
  await waitFor(() => $('input[placeholder="3"]', panel()), 'Node panel: Advanced did not open')
  const blocked = disabledControls(panel())
  assert(blocked.length === 0, 'Node panel: fields are disabled: ' + blocked.join(', '))
  assert(!/clone to edit/i.test(panel().textContent), 'Node panel: it shows the clone-to-edit notice')
  const label = $('input[placeholder="e.g. Requirements Gathering"]', panel())
  await type(label, 'Plan by root')
  await waitFor(() => node('plan').textContent.includes('Plan by root'), 'Node panel: the new phase label did not reach the canvas')
  const canvas = $('.react-flow')
  const viewport = $('.react-flow__viewport', canvas)
  const transform = viewport.style.transform
  const canvasBox = canvas.getBoundingClientRect()
  assert(canvasBox.width >= 260 && canvasBox.height >= 360, `The workflow canvas is ${Math.round(canvasBox.width)}×${Math.round(canvasBox.height)} with node properties open`)
  assert(canvasBox.left >= 0 && canvasBox.right <= innerWidth + 1, 'The workflow canvas overflows the viewport')
  const panelBox = panel().getBoundingClientRect()
  assert(panelBox.left >= 0 && panelBox.right <= innerWidth + 1, 'The node properties overflow the viewport')
  const surfaces = new Set()
  for (const appearance of ['dark', 'warm', 'light']) {
    await setAppearance(appearance)
    surfaces.add(getComputedStyle(canvas).backgroundColor)
    assert($('.react-flow__viewport', canvas) === viewport && viewport.style.transform === transform, `Changing to ${appearance} moved the visual workflow viewport`)
    assert(label.isConnected && label.value === 'Plan by root', `Changing to ${appearance} lost the unsaved node label`)
  }
  assert(surfaces.size === 3, 'The visual workflow canvas did not follow all three appearances')
  await save('Node panel')
  const stored = system.nodes.find(n => n.id === 'plan')
  assert(stored.phase_label === 'Plan by root', 'Node panel: the stored phase label is ' + stored.phase_label)
  $('button svg.lucide-x', panel()).closest('button').click()
  await waitFor(() => !panel(), 'Node panel: it did not close')
}

async function editCanvas() {
  const palette = $$('h3').find(h => h.textContent.trim() === 'Node Palette').parentElement
  const phase = $$('[draggable]', palette).find(el => el.textContent.trim() === 'Phase')
  assert(phase?.draggable, 'Canvas: palette items cannot be dragged')
  const flow = $('.react-flow')
  const box = flow.getBoundingClientRect()
  const dataTransfer = new DataTransfer()
  phase.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }))
  // Upper left: the minimap and the zoom controls cover the bottom corners of the canvas.
  const dropAt = { bubbles: true, cancelable: true, dataTransfer, clientX: box.x + box.width * 0.2, clientY: box.y + box.height * 0.25 }
  flow.dispatchEvent(new DragEvent('dragover', dropAt))
  flow.dispatchEvent(new DragEvent('drop', dropAt))
  // React Flow keeps a new node hidden until it has measured it, and hidden handles cannot be hit.
  await waitFor(() => node('phase_1')?.style.visibility === 'visible', 'Canvas: dropping a palette Phase added no node')

  const edges = edgeCount()
  const from = $('.react-flow__handle.source', node('start'))
  const to = $('.react-flow__handle.target', node('phase_1'))
  const reachable = el => document.elementFromPoint(pointerAt(el).clientX, pointerAt(el).clientY) === el
  assert(reachable(from) && reachable(to), 'Canvas: a node handle is covered or off screen; make the window larger')
  from.dispatchEvent(new MouseEvent('mousedown', pointerAt(from)))
  document.dispatchEvent(new MouseEvent('mousemove', pointerAt(to)))
  document.dispatchEvent(new MouseEvent('mouseup', pointerAt(to)))
  await waitFor(() => edgeCount() === edges + 1, 'Canvas: connecting Start to the new node added no edge')

  const placed = node('phase_1').style.transform
  node('phase_1').dispatchEvent(new MouseEvent('mousedown', pointerAt(node('phase_1'))))
  window.dispatchEvent(new MouseEvent('mousemove', pointerAt(node('phase_1'), 10)))
  window.dispatchEvent(new MouseEvent('mousemove', pointerAt(node('phase_1'), 60)))
  window.dispatchEvent(new MouseEvent('mouseup', pointerAt(node('phase_1'))))
  await waitFor(() => node('phase_1').style.transform !== placed, 'Canvas: dragging the new node did not move it')

  await setBrowserLocale('ru-RU', 'ru')
  // keyup only after the removal: sent in the same tick, React batches the key back to "up" before React Flow acts.
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
  await waitFor(() => !node('phase_1') && edgeCount() === edges, 'Canvas: the Delete key did not remove the selected node')
  document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'Delete', bubbles: true }))
  await setBrowserLocale('en-US', 'en')
  assert(node('plan') && node('end'), 'Canvas: the Delete key removed more than the selected node')
  await save('Canvas')
}

async function editJson() {
  button('JSON').click()
  await waitFor(() => editor()?.getModel().getValue().includes('Plan by root'), 'JSON: the editor did not open with the workflow')
  // The editor exists a moment before the Builder subscribes to its changes; an edit typed in between is lost.
  await settle()
  const model = editor().getModel()
  const [match] = model.findMatches('Plan by root', false, false, true, null, false)
  editor().setSelection(match.range)
  editor().trigger('keyboard', 'type', { text: 'Plan in JSON' })
  assert(model.getValue().includes('"Plan in JSON"'), 'JSON: typing in the editor did not change the workflow JSON')
  await waitFor(() => trigger().textContent.includes('*'), 'JSON: the Builder did not take the edit')
  button('Visual').click()
  await waitFor(() => node('plan')?.textContent.includes('Plan in JSON'), 'JSON: going back to Visual dropped the edit')
  await save('JSON')
  const stored = system.nodes.find(n => n.id === 'plan')
  assert(stored.phase_label === 'Plan in JSON', 'JSON: the stored phase label is ' + stored.phase_label)
}

async function deleteWorkflow() {
  const toolbar = $('input[placeholder="Workflow name"]').parentElement
  const remove = $('button svg.lucide-trash2', toolbar)?.closest('button')
  assert(remove, 'Delete: the button is not shown for a system workflow')
  remove.click()
  await waitFor(() => writes.includes(`DELETE ${system.id}`), 'Delete: no DELETE request was sent for the system workflow')
  assert(confirms.includes('Delete this workflow?'), 'Delete: no confirmation was asked')
  await waitFor(() => !trigger().textContent.includes('HITLTest'), 'Delete: the deleted workflow stayed open')
  trigger().click()
  await waitFor(() => search(), 'The workflow list did not open')
  assert(!$(`[role="option"][data-workflow-id="${system.id}"]`), 'Delete: the deleted workflow is still listed')
}

async function scrollToCanvasPastLongPrompts() {
  search()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  await waitFor(() => !search(), 'Scroll: the workflow list did not close')
  await showPrompts(true)
  for (let i = 0; i < 12; i++) button('Add prompt').click()
  await waitFor(() => $$('input[placeholder="Name"]').length >= 12, 'Scroll: Add prompt added no rows')
  const flow = $('.react-flow')
  assert(flow.getBoundingClientRect().height >= 400, `Scroll: long prompts squeezed the canvas to ${flow.getBoundingClientRect().height}px`)
  flow.scrollIntoView({ block: 'end' })
  await settle()
  const box = flow.getBoundingClientRect()
  assert(box.top >= 0 && box.bottom <= innerHeight + 1, `Scroll: the canvas cannot be scrolled into view (top ${box.top}, bottom ${box.bottom})`)
  button('JSON').click()
  const editorHeight = () => editorFrame()?.contentDocument.querySelector('.monaco-editor')?.getBoundingClientRect().height ?? 0
  await waitFor(() => editorHeight() >= 300, 'Scroll: long prompts squeezed the JSON editor below 300px')
  button('Visual').click()
}

createRoot(document.getElementById('root')).render(
  <MemoryRouter initialEntries={['/workflow-builder?workflow=missing']}>
    <AuthProvider>
      <PreferencesProvider>
        <AppearanceChoices />
        <Routes>
          <Route path="/workflow-builder" element={<ProtectedRoute><WorkflowEditor /></ProtectedRoute>} />
        </Routes>
      </PreferencesProvider>
    </AuthProvider>
  </MemoryRouter>,
)

;(async () => {
  await waitFor(() => document.body.textContent.includes('Workflow "missing" was not found or is not accessible.'), 'The missing workflow was not reported')
  button('dismiss').click()
  await openSystemWorkflow()
  if (new URLSearchParams(location.search).has('viewport')) {
    await editNodeInPanel()
    return 'workflow canvas and node editor in all three appearances'
  }
  await checkWorkflowControls({ $, $$, button, waitFor, showPrompts, type, assert, system })
  await checkOperationFailures({ $, button, waitFor, trigger, assert, notices, setRefuseOperation: value => { refuseOperation = value } })
  await checkClone({ $, button, waitFor, trigger, assert, notices, system })
  await renameAndSave()
  await editNodeInPanel()
  await editCanvas()
  await editJson()
  await checkDagFailures({ $, button, editor, editorFrame, trigger, waitFor, assert, notices, rejectDag: reason => { rejectedDag = reason } })
  await deleteWorkflow()
  await scrollToCanvasPastLongPrompts()
  button('JSON').click()
  const monacoChecks = { editor, editorFrame, waitFor, assert, setBrowserLocale, setAppearance }
  await checkEditorLanguage(monacoChecks)
  await checkEditorLineEndings(monacoChecks)
  await checkJsonDiagnostics(monacoChecks)
  await checkCompletionDetailContrast(monacoChecks)
  return 'root on a system workflow: rename and Save, node panel, palette and canvas, JSON editor, Delete; canvas and JSON editor keep their height past long prompts'
})()
  .then(summary => {
    result.dataset.status = 'passed'
    result.textContent = 'PASS: ' + summary
  })
  .catch(error => {
    result.dataset.status = 'failed'
    result.textContent = 'FAIL: ' + error.message
  })
