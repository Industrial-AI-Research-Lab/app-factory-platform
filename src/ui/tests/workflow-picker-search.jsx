import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import WorkflowEditor from '../src/pages/WorkflowEditor'
import ProtectedRoute from '../src/components/ProtectedRoute'
import { AuthProvider } from '../src/hooks/useAuth'
import { asTenant, failList, installFakeBackend, lateList, records, requests, writes } from './workflow-picker-search.backend.js'
import { $, $$, assert, counter, openList, press, search, settle, trigger, type, waitFor } from './workflow-picker-search.dom.js'
import { verifyLateList } from './workflow-picker-search.late-list.js'
import '../src/index.css'

const result = document.getElementById('result')

installFakeBackend()

const rowIds = () => $$('[role="option"][data-workflow-id]').map(o => o.dataset.workflowId)
const activeOption = () => document.getElementById(search().getAttribute('aria-activedescendant'))
const idOf = (tenantId, name) => records.find(w => w.tenant_id === tenantId && w.name === name).id

async function pickOpenWorkflow(how) {
  await openList()
  assert(activeOption().getAttribute('aria-current') === 'true', 'K1: the open workflow is not highlighted')
  if (how === 'Enter') press('Enter')
  else activeOption().click()
  await waitFor(() => !search() && document.activeElement === trigger(), `${how} on the open workflow did not close the list`)
}

function assertActiveVisible(message) {
  const list = $('[role="listbox"] > div')
  const row = activeOption().getBoundingClientRect()
  const box = list.getBoundingClientRect()
  assert(row.top >= box.top - 1 && row.bottom <= box.bottom + 1, message)
}

async function assertSearch(query, expected, note) {
  await type(search(), query)
  const ids = rowIds()
  assert(JSON.stringify(ids) === JSON.stringify(expected), `${note}: "${query}" gave ${ids.join(', ')}`)
  assert(activeOption()?.dataset.workflowId === expected[0], `${note}: the first result is not highlighted`)
  assert(counter() === `${expected.length} of ${records.length}`, `${note}: counter shows ${counter()}`)
}

async function verifyRoot() {
  await waitFor(() => trigger()?.textContent.includes('Build Workflow'), 'Root default list did not load')
  await openList()
  assert(counter() === '5 workflows', 'Root default scope is not its own five workflows: ' + counter())
  press('Escape')
  await waitFor(() => !search(), 'K8: Esc did not close the list')
  assert(document.activeElement === trigger(), 'K8: focus did not return to the button')

  $('button[title="Tenants whose workflows are listed"]').click()
  await waitFor(() => $$('label').some(l => l.textContent.trim() === 'All tenants'), 'Tenant picker did not open')
  $$('label').find(l => l.textContent.trim() === 'All tenants').querySelector('input').click()
  await waitFor(() => requests.some(r => r.includes('all_tenants=true')), 'All tenants were not requested')
  $('button[title="Tenants whose workflows are listed"]').click()
  await settle()

  await openList()
  assert(counter() === '40 workflows', 'K1: counter shows ' + counter())
  const headers = $$('[data-group-header]').map(h => h.textContent)
  assert(
    JSON.stringify(headers) === JSON.stringify(['root5', 'cooilman10', 'coscientist1', 'demo1', 'urban10', 'urban_external9', 'system4']),
    'K10: groups are ' + headers.join(' | '),
  )
  assert(!$('[role="listbox"] [data-tenant-badge]'), 'K10: grouped rows must not carry tenant badges')
  assert(activeOption().dataset.workflowId === idOf('__root__', 'default_build'), 'K1: the open workflow is not highlighted')
  assertActiveVisible('K1: the open workflow is not in view')
  const panel = search().closest('.absolute')
  assert(Math.round(panel.getBoundingClientRect().width) === 480, 'K11: panel is not 480 px wide')
  const listHeight = Math.round($('[role="listbox"] > div').getBoundingClientRect().height)
  // Mirrors the list's max-height class in WorkflowPickerPanel.jsx.
  const listCap = Math.round(Math.min(440, innerHeight - 14 * parseFloat(getComputedStyle(document.documentElement).fontSize)))
  assert(listHeight === listCap, `K11: list is ${listHeight} px high, not ${listCap}`)

  const readsBeforeTyping = requests.length
  const masterIds = [idOf('urban', 'urban_master_planer_903c'), idOf('urban_external', 'urban_master_planer_903c'), idOf('__system__', 'urban_master_planer_903c_artifact_guard_v1')]
  await assertSearch('master', masterIds, 'K2/K4')
  assert($$('[role="option"][data-workflow-id] mark').length >= 3, 'K5: matches are not highlighted')
  assert($$('[role="listbox"] [data-tenant-badge]').length === 3, 'K10: search results need a tenant badge each')
  await assertSearch('MASTER', masterIds, 'K2 case')
  await assertSearch('artifact guard', [idOf('__system__', 'urban_master_planer_903c_artifact_guard_v1')], 'K2 words')
  const blocksnet = [
    idOf('urban', 'urban_blocksnet_a2a'), idOf('urban_external', 'urban_blocksnet_a2a'),
    idOf('urban', 'quick_urban_blocksnet_a2a'), idOf('urban_external', 'quick_urban_blocksnet_a2a'),
  ]
  await assertSearch('blocksnet a2a', blocksnet, 'K2 words')
  await assertSearch('auction', [idOf('__root__', 'default_build'), idOf('__system__', 'default_build')], 'K5 long description')
  const longLine = activeOption().textContent
  assert(longLine.includes('long description: ') && $('mark', activeOption()).textContent === 'auction', 'K5: no long description line')
  await assertSearch('школ', [idOf('urban', 'urban_school_provisioning'), idOf('urban_external', 'urban_school_provisioning')], 'K2 cyrillic')
  assert(requests.length === readsBeforeTyping, 'K3: typing sent requests: ' + requests.slice(readsBeforeTyping).join(', '))

  await type(search(), 'qwerty')
  assert($('[role="listbox"]').textContent.includes('No workflows match "qwerty"'), 'K7: no empty message')
  assert(activeOption().textContent.includes('New Workflow'), 'K7: New Workflow is not reachable')
  $('button[aria-label="Clear search"]').click()
  await settle()
  assert(search().value === '' && document.activeElement === search() && counter() === '40 workflows', 'K1: clear did not reset the search')

  await type(search(), 'blocksnet a2a')
  press('ArrowDown')
  await settle()
  press('Enter')
  await waitFor(() => !search(), 'K6: Enter did not open the highlighted workflow')
  assert(trigger().textContent.includes('urban_blocksnet_a2a') && trigger().textContent.includes('urban_external'), 'I1: the wrong workflow loaded')
  assert(document.activeElement === trigger(), 'K6: focus did not return to the button')

  await openList()
  assert(search().value === '' && counter() === '40 workflows', 'K8: reopening kept the old search')
  assert(activeOption().dataset.workflowId === blocksnet[1], 'K1: the open workflow is not highlighted on reopen')
  assertActiveVisible('K1: the open workflow far down the list is not scrolled into view')
  const start = Number(activeOption().id.split('-option-')[1])
  press('PageUp')
  await settle()
  assert(Number(activeOption().id.split('-option-')[1]) === start - 8, 'K6: PageUp did not move eight rows')
  press('Tab')
  await waitFor(() => !search(), 'K6: Tab did not close the list')
  assert(document.activeElement === trigger(), 'K6: Tab did not return focus to the button')

  await openList()
  search().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  await settle()
  assert(search(), 'K8: a press in the search field closed the list')
  $('.react-flow__pane').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  await waitFor(() => !search(), 'K8: a press on the canvas did not close the list')

  const node = () => $('.react-flow__node[data-id="plan"]')
  const box = node().getBoundingClientRect()
  const at = { bubbles: true, cancelable: true, view: window, button: 0, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }
  node().dispatchEvent(new MouseEvent('mousedown', at))
  window.dispatchEvent(new MouseEvent('mouseup', at))
  node().dispatchEvent(new MouseEvent('click', at))
  await waitFor(() => node()?.classList.contains('selected'), 'Could not select a canvas node')
  await openList()
  for (const key of ['Backspace', 'Delete', 'ArrowDown', 'ArrowUp']) press(key)
  await settle()
  assert(node()?.classList.contains('selected'), 'I3: keys in the search field touched the selected node')
  press('Escape')
  await waitFor(() => !search(), 'K8: Esc did not close the list')
  for (const how of ['Enter', 'A click']) {
    await pickOpenWorkflow(how)
    assert(node()?.classList.contains('selected'), `${how} on the open workflow loaded it again`)
  }

  const nameInput = $('input[placeholder="Workflow name"]')
  nameInput.focus()
  press('Escape', nameInput)
  await settle()
  assert(!search() && document.activeElement === nameInput, 'I4: Esc outside the list changed focus or opened it')

  await type(nameInput, 'Blocks Renamed')
  await waitFor(() => trigger().textContent.includes('*'), 'K9: edits did not mark the workflow')
  for (const how of ['Enter', 'A click']) {
    await pickOpenWorkflow(how)
    assert(nameInput.value === 'Blocks Renamed' && trigger().textContent.includes('*'), `${how} on the open workflow dropped its unsaved edits`)
  }
  await openList()
  assert($('[role="listbox"]').parentElement.textContent.includes(
    'Unsaved changes to "Blocks Renamed" will be lost if you open another workflow or start a new one.',
  ), 'K9: no unsaved-changes warning')
  await type(search(), 'school')
  press('Enter')
  await waitFor(() => !search(), 'K9: picking another workflow asked for confirmation')
  assert(trigger().textContent.includes('Urban School Provisioning') && !trigger().textContent.includes('*'), 'K9: the other workflow did not open at once')
  await openList()
  await type(search(), 'school')
  press('ArrowDown')
  await settle()
  assert(activeOption().dataset.workflowId === idOf('urban_external', 'urban_school_provisioning') && !activeOption().hasAttribute('aria-current'), 'The same-named workflow of another tenant counts as the open one')
  press('Enter')
  await waitFor(() => !search() && trigger().textContent.includes('urban_external'), 'The same-named workflow of another tenant did not open')

  const writesBefore = writes.length
  await type(nameInput, 'Urban Master Planer')
  await openList()
  await type(search(), 'blocksnet')
  $('.react-flow__pane').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  await waitFor(() => !search(), 'List did not close before Save')
  $$('button').find(b => b.textContent.trim() === 'Save').click()
  await waitFor(() => document.body.textContent.includes('A workflow named "Urban Master Planer" already exists'), 'I2: Save missed the duplicate hidden by the search')
  assert(writes.length === writesBefore, 'I2: Save sent a request for a duplicate name')

  await type(nameInput, 'Urban School Provisioning v2')
  $$('button').find(b => b.textContent.trim() === 'Save').click()
  await waitFor(() => writes.length === writesBefore + 1 && !trigger().textContent.includes('*'), 'Save did not finish')
  await openList()
  assert(!$('[role="listbox"]').parentElement.textContent.includes('Unsaved changes'), 'K9: the warning stayed after Save')
  press('Escape')
  await waitFor(() => !search(), 'K8: Esc did not close the list')

  const tenantPicker = () => $('button[title="Tenants whose workflows are listed"]')
  const allTenants = () => $$('label').find(l => l.textContent.trim() === 'All tenants')?.querySelector('input')
  const firstRootName = records.find(w => w.tenant_id === '__root__').display_name
  const asked = []
  const realConfirm = window.confirm
  const answer = reply => { window.confirm = message => { asked.push(message); return reply } }

  await type(nameInput, 'Urban School Provisioning v3')
  await waitFor(() => trigger().textContent.includes('*'), 'Edits did not mark the workflow')
  answer(false)
  const readsBeforeCancel = requests.length
  tenantPicker().click()
  await waitFor(() => allTenants(), 'Tenant picker did not open')
  allTenants().click()
  await settle()
  assert(asked.length === 1 && asked[0].includes('"Urban School Provisioning v3" has unsaved changes'), 'Hiding the open workflow\'s tenant did not ask first: ' + asked.join(' | '))
  assert(requests.length === readsBeforeCancel && allTenants().checked, 'Cancel still changed the tenant pick')
  assert(trigger().textContent.includes('Urban School Provisioning v3') && trigger().textContent.includes('*'), 'Cancel dropped the unsaved edits')

  answer(true)
  allTenants().click()
  await waitFor(() => requests[requests.length - 1].endsWith('?tenant_id=__root__'), 'Root scope was not requested again')
  await waitFor(() => trigger().textContent.includes(firstRootName) && !trigger().textContent.includes('*'), 'Hiding the open workflow\'s tenant did not open the first listed workflow')
  tenantPicker().click()
  await settle()
  await openList()
  assert(counter() === '5 workflows', 'Narrowed scope shows ' + counter())
  assert(activeOption().getAttribute('aria-current') === 'true', 'The workflow that opened is not the highlighted open one')
  press('Escape')
  await waitFor(() => !search(), 'K8: Esc did not close the list')

  tenantPicker().click()
  await waitFor(() => allTenants(), 'Tenant picker did not open again')
  allTenants().click()
  await waitFor(() => requests[requests.length - 1].endsWith('?all_tenants=true'), 'All tenants were not requested again')
  tenantPicker().click()
  await settle()
  await openList()
  await type(search(), 'school')
  press('Enter')
  await waitFor(() => !search() && trigger().textContent.includes('Urban School Provisioning'), 'Another tenant\'s workflow did not open')
  tenantPicker().click()
  await waitFor(() => allTenants(), 'Tenant picker did not open a third time')
  allTenants().click()
  await waitFor(() => trigger().textContent.includes(firstRootName), 'Hiding a saved workflow\'s tenant did not switch to the first listed workflow')
  assert(asked.length === 2, 'Hiding the tenant of a workflow without edits asked anyway')
  tenantPicker().click()
  await settle()
  window.confirm = realConfirm

  await openList()
  await type(search(), 'qwerty')
  press('Enter')
  await waitFor(
    () => !search() && nameInput.value === 'New Workflow' && trigger().textContent.includes('*'),
    'An unsaved new workflow did not open',
  )
  await openList()
  assert(activeOption() === $$('[role="option"][data-workflow-id]')[0], 'K1: with the open workflow outside the list, the first row must be highlighted')
  press('Escape')
  return 'root: groups, search, keys, closing, warning, duplicate check, unpicking the open workflow\'s tenant'
}

async function verifyFailedList() {
  await waitFor(() => document.body.textContent.includes('Could not load workflows. Refresh and try again.'), 'A failed workflow list was not reported')
  assert(trigger(), 'A failed workflow list took the page down')
  await openList()
  assert(counter() === '0 workflows', 'Failed list counter shows ' + counter())
  assert(activeOption().textContent.includes('New Workflow'), 'Failed list does not offer New Workflow')
  press('Escape')
  return 'failed list: page stays up, error shown, New Workflow offered'
}

async function verifyTenant() {
  await waitFor(() => trigger()?.textContent.includes('PZZ + GenPlan Smoke'), 'Tenant list did not load')
  await openList()
  assert(counter() === '10 workflows', 'Tenant sees ' + counter())
  assert(!$('[data-group-header]') && !$('[data-tenant-badge]'), 'A tenant user must see no groups or badges')
  await type(search(), 'master')
  assert(JSON.stringify(rowIds()) === JSON.stringify([idOf('urban', 'urban_master_planer_903c')]), 'Tenant search: ' + rowIds().join(', '))
  assert(counter() === '1 of 10', 'Tenant counter shows ' + counter())
  press('Escape')
  return 'tenant: own ten workflows, no groups or badges'
}

createRoot(document.getElementById('root')).render(
  <MemoryRouter initialEntries={['/workflow-builder']}>
    <AuthProvider>
      <Routes>
        <Route path="/workflow-builder" element={<ProtectedRoute><WorkflowEditor /></ProtectedRoute>} />
      </Routes>
    </AuthProvider>
  </MemoryRouter>,
)

;(lateList ? verifyLateList() : failList ? verifyFailedList() : asTenant ? verifyTenant() : verifyRoot())
  .then(summary => {
    result.dataset.status = 'passed'
    result.textContent = 'PASS: ' + summary
  })
  .catch(error => {
    result.dataset.status = 'failed'
    result.textContent = 'FAIL: ' + error.message
  })
