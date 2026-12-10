import { connection, params, requests, state } from './tenant-llm.backend.js'

const assert = (value, message) => { if (!value) throw new Error(message) }
export async function waitFor(check, message = 'Expected UI state did not appear', timeout = 5000) {
  const deadline = performance.now() + timeout
  while (!check()) {
    if (performance.now() > deadline) throw new Error(message)
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  return check()
}
const button = (text, scope = document) => [...scope.querySelectorAll('button')].find(node => node.textContent.trim() === text)
const sheet = () => document.querySelector('[role="dialog"]')
const section = () => document.querySelector('section[aria-label="LLM gateway"]')
function type(name, value) {
  const input = document.querySelector(`[name="${name}"]`)
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
async function open() {
  button('Edit gateway').click()
  await waitFor(sheet)
}
async function save() {
  button('Save', sheet()).click()
  await waitFor(() => !sheet(), 'The gateway did not save')
}
const patches = () => requests.filter(request => request.method === 'PATCH')
const hasText = text => document.body.textContent.includes(text)
async function closePicker() {
  document.querySelector('h1').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  await waitFor(() => !document.querySelector('input[placeholder="Search models…"]'))
}
async function openPicker() {
  const picker = button('Select a model') || button('openai/gateway-model')
  picker.click()
  await waitFor(() => document.querySelector('input[placeholder="Search models…"]'))
}

export async function runChecks() {
  if (params.has('pollRecovery')) {
    const endpointRequests = () => requests.filter(request => request.path === '/api/tenants/acme/llm-connections' && request.method === 'GET')
    await waitFor(() => endpointRequests().length >= 4, 'Catalog polling did not continue after repeated failures', 9000)
    assert(state.pollFailureCount === 2, 'The fixture did not return two consecutive failures')
    await waitFor(() => hasText('Catalog synchronized') && button('Refresh catalog')?.disabled === false && !hasText('Temporary gateway failure'), 'The UI did not recover after polling')
    const recoveredRequestCount = endpointRequests().length
    await new Promise(resolve => setTimeout(resolve, 2200))
    assert(endpointRequests().length === recoveredRequestCount, 'Polling continued after the catalog became ready')
    return
  }
  if (params.has('general')) {
    await waitFor(() => hasText('Default Model'))
    assert(!document.querySelector('#openai') && !hasText('OpenAI API Key'), 'The dead browser key field remains')
    return
  }
  if (params.has('root')) {
    const toggle = await waitFor(() => document.querySelector('button[title="Tenant settings"]'))
    toggle.click()
    await waitFor(() => document.querySelector('[name="gateway_key"][placeholder="********"]'))
    assert(requests.some(request => request.path === '/api/tenants/acme/llm-connections'), 'Gateway uses the wrong tenant')
    type('gateway_url', 'https://updated.example/v1')
    state.holdSave = true
    button('Save changes', sheet()).click()
    await waitFor(() => state.releaseSave && button('Close').disabled, 'Organization can close during a gateway write')
    state.holdSave = false
    state.releaseSave()
    await waitFor(() => !sheet())
    assert(patches().length === 1 && !Object.hasOwn(patches()[0].body, 'api_key'), 'Common save sent a blank key')
    toggle.click()
    await waitFor(() => document.querySelector('[name="gateway_key"]'))
    type('gateway_key', 'replacement-key')
    button('Save changes', sheet()).click()
    await waitFor(() => !sheet())
    assert(patches().at(-1).body.api_key === 'replacement-key', 'Common save did not rotate the key')
    toggle.click()
    await waitFor(() => document.querySelector('[name="gateway_key"]'))
    assert(document.querySelector('[name="gateway_key"]').value === '', 'The saved key remains in the organization form')
    await waitFor(() => hasText('Input: $0.25'))
    assert(requests.filter(request => request.path === '/api/settings/models').at(-1).query.get('tenant_id') === 'acme', 'Inline picker uses another tenant')
    button('Refresh catalog').click()
    await waitFor(() => hasText('Input: $1.25'))
    return
  }
  if (params.has('create')) {
    await waitFor(() => button('Set up gateway'))
    button('Set up gateway').click()
    await waitFor(sheet)
    button('Save', sheet()).click()
    await waitFor(() => sheet().textContent.includes('Enter an API key.'))
    assert(!requests.some(request => request.method === 'POST' && request.path.endsWith('/llm-connections')), 'An invalid connection was submitted')
    type('gateway_url', 'https://litellm.example/v1')
    type('gateway_key', 'fixture-new-key')
    const select = document.querySelector('[name="gateway_type"]')
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'litellm')
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await save()
    const created = requests.find(request => request.method === 'POST' && request.path.endsWith('/llm-connections'))
    assert(created.body.type === 'litellm' && created.body.api_key === 'fixture-new-key' && created.body.slug === 'default', 'Gateway creation payload is wrong')
    assert(section().textContent.includes('********') && !section().textContent.includes('fixture-new-key'), 'Creation does not return a masked key')
    return
  }
  await waitFor(() => section()?.textContent.includes('********'), 'Gateway and masked key did not load')
  assert(requests.some(request => request.path === '/api/tenants/acme/llm-connections'), 'Gateway was requested for the wrong tenant')
  if (params.has('pagination')) {
    await openPicker()
    const first = await waitFor(() => [...document.querySelectorAll('button')].find(node => node.textContent.includes('Page model 0')))
    const list = first.parentElement
    list.scrollTop = list.scrollHeight
    await waitFor(() => requests.some(request => request.path === '/api/settings/models' && request.query.get('offset') === '50'), 'Scrolling did not request the next model page')
    await waitFor(() => list.textContent.includes('Page model 54'))
    assert(list.querySelectorAll('button').length === 55, 'Pagination lost or duplicated model rows')
    return
  }
  await open()
  assert(document.querySelector('[name="gateway_key"]').value === '', 'The stored key mask was copied into the new-key field')
  assert(button('Save', sheet()).disabled, 'An unchanged form can be submitted')
  if (params.has('race') || params.has('raceSwitch')) {
    type('gateway_key', 'replacement-key')
    state.concurrentEdit = true
    await waitFor(() => connection.base_url === 'https://other-admin.example/v1', 'Background polling did not see the concurrent edit')
    button('Save', sheet()).click()
    if (params.has('raceSwitch')) {
      await waitFor(() => sheet()?.textContent.includes('The edited connection was disabled'), 'Save was sent to a different gateway')
      assert(patches().at(-1).path.endsWith('/legacy-bifrost'), 'Save used the new active connection instead of the original slug')
      return
    }
    await waitFor(() => sheet()?.textContent.includes('This record changed. Reload it and try again.'), 'The draft silently overwrote another administrator instead of conflicting')
    assert(patches().at(-1).body.version === 3, 'Draft used a newer version it was not edited against')
    return
  }
  if (params.has('validation') || params.has('slowReload')) {
    state.saveFailure = 'Gateway URL is forbidden'
    state.saveStatus = 422
    type('gateway_url', 'https://forbidden.example/v1')
    button('Save', sheet()).click()
    await waitFor(() => sheet()?.textContent.includes('Gateway URL is forbidden'))
    assert(document.querySelector('[name="gateway_url"]').value === 'https://forbidden.example/v1', 'Validation lost the draft')
    assert(!button('Save', sheet()).disabled, 'Validation unnecessarily prevents correcting and saving')
    if (params.has('slowReload')) {
      button('Cancel', sheet()).click()
      state.slowReload = true
      button('Reload gateway settings').click()
      await waitFor(() => section().textContent.includes('Catalog synchronized') && !section().textContent.includes('Loading gateway'), 'A background poll left foreground reload stuck in Loading')
      return
    }
    state.saveFailure = null
    type('gateway_url', 'https://corrected.example/v1')
    await save()
    assert(connection.base_url === 'https://corrected.example/v1', 'Corrected endpoint was not saved')
    return
  }
  type('gateway_url', 'https://updated.example/v1')
  await save()
  assert(patches().length === 1, 'Expected one URL patch')
  assert(!Object.hasOwn(patches()[0].body, 'api_key'), 'URL patch sent a key')
  assert(patches()[0].body.version === 3, 'The expected version was not sent')
  assert(!Object.hasOwn(patches()[0].body, 'provider_options'), 'Hidden provider options were overwritten')
  if (params.has('saveSyncError')) {
    await waitFor(() => section().textContent.includes('Gateway saved. Catalog synchronization failed.'))
    return
  }
  await open()
  type('gateway_key', 'replacement-key')
  await save()
  assert(patches().at(-1).body.api_key === 'replacement-key', 'Key rotation did not send the new value')
  assert(!section().textContent.includes('replacement-key'), 'The new key is visible after saving')
  await open()
  assert(document.querySelector('[name="gateway_key"]').value === '', 'The saved key was retained in the form')
  button('Cancel', sheet()).click()
  await waitFor(() => !sheet())

  await openPicker()
  await waitFor(() => hasText('Input: $0.25') && hasText('OpenRouter reference'))
  assert(!hasText('AppFactory Gateway Model'), 'The model name is not masked')
  const modelRequests = requests.filter(request => request.path === '/api/settings/models')
  assert(modelRequests.at(-1).query.get('tenant_id') === 'acme', 'Picker uses another tenant catalog')
  const search = document.querySelector('input[placeholder="Search models…"]')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, 'unknown')
  search.dispatchEvent(new Event('input', { bubbles: true }))
  await waitFor(() => requests.some(request => request.query.get('q') === 'unknown'))
  await waitFor(() => hasText('Input: Unknown'))
  await closePicker()

  state.refreshFailure = true
  button('Refresh catalog').click()
  await waitFor(() => section().textContent.includes('Provider timeout'), 'Refresh error was not reread from the connection')
  state.refreshFailure = false
  button('Refresh catalog').click()
  await waitFor(() => section().textContent.includes('Catalog refresh finished.'))
  await openPicker()
  await waitFor(() => hasText('Input: $1.25'), 'Refreshed prices were not loaded')
  const model = [...document.querySelectorAll('button')].find(node => node.textContent.includes('AppFactory Gateway Model'))
  model.click()
  await waitFor(() => !document.querySelector('input[placeholder="Search models…"]'))
  assert(button('openai/gateway-model'), 'Selected model ID changed')

  state.modelFailure = true
  await openPicker()
  await waitFor(() => hasText('Could not load models.'))
  state.modelFailure = false
  button('Try again').click()
  await waitFor(() => hasText('Input: $1.25'))
  await closePicker()

  state.saveFailure = 'Another administrator changed the gateway'
  await open()
  type('gateway_url', 'https://conflict.example/v1')
  button('Save', sheet()).click()
  await waitFor(() => sheet()?.textContent.includes('This record changed. Reload it and try again.'))
  assert(!sheet().textContent.includes('Another administrator changed the gateway'), 'The conflict message used raw backend text instead of the localized code')
  assert(button('Save', sheet()).disabled, 'A version conflict can silently overwrite the connection')
  button('Cancel', sheet()).click()
  await waitFor(() => !sheet())
  state.saveFailure = null
  button('Reload gateway settings').click()
  await waitFor(() => button('Edit gateway') && !button('Edit gateway').disabled)
  assert(connection.base_url === 'https://updated.example/v1', 'A rejected patch changed stored data')
}
