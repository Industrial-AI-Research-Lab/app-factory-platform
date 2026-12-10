import { listGate, records } from './workflow-picker-search.backend.js'
import { $, $$, assert, counter, openList, press, search, settle, trigger, type, waitFor } from './workflow-picker-search.dom.js'

export async function verifyLateList() {
  await waitFor(() => trigger()?.textContent.includes('Build Workflow'), 'Root default list did not load')
  const nameInput = $('input[placeholder="Workflow name"]')
  const firstRootName = records.find(w => w.tenant_id === '__root__').display_name
  const tenantBox = label => $$('label').find(l => l.textContent.trim() === label)?.querySelector('input')
  const asked = []
  let reply = false
  window.confirm = message => { asked.push(message); return reply }
  const shows = (name, edited) => trigger().textContent.includes(name) && trigger().textContent.includes('*') === edited

  async function pickTenants(...labels) {
    $('button[title="Tenants whose workflows are listed"]').click()
    await waitFor(() => tenantBox('All tenants'), 'Tenant picker did not open')
    for (const label of labels) {
      tenantBox(label).click()
      await settle()
    }
    $('button[title="Tenants whose workflows are listed"]').click()
    await settle()
  }
  async function listed(count) {
    await openList()
    await waitFor(() => counter() === count, `The list shows ${counter()}, not ${count}`)
    press('Escape')
    await waitFor(() => !search(), 'K8: Esc did not close the list')
  }
  async function open(query, name) {
    await openList()
    await type(search(), query)
    press('Enter')
    await waitFor(() => !search() && trigger().textContent.includes(name), `${name} did not open`)
  }
  const holdLists = () => { listGate.closed = true }
  async function releaseList(count) {
    listGate.closed = false
    listGate.waiting.shift()()
    await listed(count)
  }
  const listErrorShown = () => document.body.textContent.includes('Could not load workflows. Refresh and try again.')
  async function failHeldList() {
    listGate.closed = false
    listGate.waiting.shift()(true)
    await waitFor(listErrorShown, 'The failed workflow list was not reported')
  }

  await pickTenants('All tenants')
  await listed('40 workflows')
  await open('school', 'Urban School Provisioning')
  holdLists()
  await pickTenants('All tenants')
  await type(nameInput, 'AppFactory school plan')
  await releaseList('5 workflows')
  assert(asked.length === 1 && asked[0].startsWith('"AppFactory school plan" has unsaved changes'), 'Edits made while the list loaded were dropped without a question: ' + asked.join(' | '))
  assert(shows('AppFactory school plan', true), 'Cancel on the late question closed the workflow anyway')

  await pickTenants('All tenants')
  await listed('40 workflows')
  await open('master', 'Urban Master Planer')
  holdLists()
  await pickTenants('All tenants')
  await open('simple coding', 'simple coding')
  await type(nameInput, 'simple coding v2')
  await releaseList('5 workflows')
  assert(asked.length === 1 && shows('simple coding v2', true), 'The late list closed a workflow opened while it loaded')

  await pickTenants('All tenants')
  await listed('40 workflows')
  await open('school', 'Urban School Provisioning')
  holdLists()
  await pickTenants('All tenants', 'All tenants')
  await releaseList('5 workflows')
  await releaseList('40 workflows')
  assert(asked.length === 1 && shows('Urban School Provisioning', false), 'The list for an earlier tenant pick closed the workflow')

  holdLists()
  await pickTenants('All tenants')
  await releaseList('5 workflows')
  assert(asked.length === 1 && shows(firstRootName, false), 'A late list did not close the workflow whose tenant was hidden')

  await pickTenants('All tenants')
  await listed('40 workflows')
  await open('school', 'Urban School Provisioning')
  await type(nameInput, '')
  reply = true
  holdLists()
  await pickTenants('All tenants')
  await releaseList('5 workflows')
  assert(asked.length === 2 && asked[1].startsWith('"Untitled" has unsaved changes'), 'Hiding an unnamed workflow asked: ' + asked.slice(1).join(' | '))
  assert(shows(firstRootName, false), 'A close confirmed at the click did not happen once the list arrived')

  await pickTenants('trial')
  await listed('5 workflows')
  holdLists()
  await pickTenants('__root__')
  await type(nameInput, 'Build Workflow v2')
  await releaseList('0 workflows')
  assert(asked.length === 3 && asked[2].startsWith('"Build Workflow v2" has unsaved changes'), 'Edits made while an empty list loaded were not asked about: ' + asked.slice(2).join(' | '))
  assert(nameInput.value === 'New Workflow' && trigger().textContent.includes('*'), 'Closing over an empty list did not open a new workflow')

  holdLists()
  await pickTenants('demo')
  await releaseList('1 workflow')
  assert(asked.length === 3 && nameInput.value === 'New Workflow' && trigger().textContent.includes('*'), 'A tenant pick closed a workflow that was never saved')

  await pickTenants('All tenants')
  await listed('40 workflows')
  await open('school', 'Urban School Provisioning')
  holdLists()
  await pickTenants('All tenants')
  await failHeldList()
  assert(asked.length === 3 && shows('Urban School Provisioning', false), 'A failed list closed the workflow whose tenant was hidden')
  await listed('40 workflows')

  $$('button').find(b => b.textContent.trim() === 'dismiss').click()
  await waitFor(() => !listErrorShown(), 'Dismiss did not clear the failed list error')
  await pickTenants('All tenants')
  await open('master', 'Urban Master Planer')
  await type(nameInput, 'Kept edits')
  holdLists()
  await pickTenants('All tenants')
  await failHeldList()
  assert(asked.length === 4 && asked[3].startsWith('"Kept edits" has unsaved changes'), 'Hiding the edited workflow did not ask first: ' + asked.slice(3).join(' | '))
  assert(shows('Kept edits', true) && nameInput.value === 'Kept edits', 'A failed list dropped edits whose close was confirmed at the click')
  await listed('40 workflows')

  await pickTenants('All tenants')
  await listed('40 workflows')
  await open('school', 'Urban School Provisioning')
  await type(nameInput, 'Urban School Provisioning v1')
  holdLists()
  await pickTenants('All tenants')
  reply = false
  await type(nameInput, 'AppFactory school v2')
  await releaseList('1 workflow')
  assert(asked.length === 6 && asked[5].startsWith('"AppFactory school v2" has unsaved changes'), 'Edits made after the OK were dropped without a question: ' + asked.slice(4).join(' | '))
  assert(shows('AppFactory school v2', true) && nameInput.value === 'AppFactory school v2', 'Cancel on the question about edits made after the OK closed the workflow')

  await pickTenants('All tenants')
  await listed('40 workflows')
  reply = true
  holdLists()
  await pickTenants('All tenants')
  await type(nameInput, 'AppFactory school v3')
  await releaseList('1 workflow')
  assert(asked.length === 8 && asked[7].startsWith('"AppFactory school v3" has unsaved changes'), 'Edits made after the second OK were not asked about: ' + asked.slice(6).join(' | '))
  assert(shows('CoScientist_demo', false), 'OK on the question about edits made after the first OK did not close the workflow')
  return 'late list: edits and workflows from the wait kept or asked about, also after a confirmed close, an older pick or a failed list closes nothing, clean, confirmed and empty-list closes still happen'
}
