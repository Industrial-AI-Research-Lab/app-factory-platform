import React from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import AgentConfigurations from '../src/pages/AgentConfigurations'
import { AuthProvider } from '../src/hooks/useAuth'
import '../src/index.css'

const params = new URLSearchParams(window.location.search)
const tenantScope = params.has('tenant-scope')
const configRequests = []
if (tenantScope) localStorage.setItem('access_token', 'test-token')
const customIdOnly = params.has('custom-id')
const nestedClone = params.has('nested')
const keepDefault = params.has('default') || customIdOnly
const label = nestedClone ? 'Copy of Sales Analyst' : keepDefault ? 'Copy of Planner' : params.has('wire')
  ? 'sales_analyst'
  : 'Sales Analyst'
const source = {
  id: 'planner',
  name: 'planner',
  display_name: 'Planner',
  type: 'generic',
  agent_class: 'GenericAgent',
  model: 'gpt-5-mini',
  ...(tenantScope ? { tenant_id: 'tenant-b' } : {}),
  system_prompt: 'Plan the work.',
  enabled: true,
  allowed_tools: [],
  allowed_mcp_tools: [],
  allowed_phases: [],
}
const records = [source]
const posts = []
let listReads = 0
const result = document.getElementById('result')

window.fetch = async (input, options = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
  const method = options.method || 'GET'
  let value = []
  if (tenantScope && url.pathname === '/api/auth/me') {
    value = { user_id: 'root', role: 'root', tenant_id: '__root__' }
  } else if (url.pathname === '/api/configurations/agents/' && method === 'GET') {
    listReads += 1
    value = records
  } else if (url.pathname === '/api/configurations/agents/' && method === 'POST') {
    const body = JSON.parse(options.body)
    posts.push(body)
    value = { ...body, name: body.id }
    const submittedName = String(body.name || '').trim()
    if (submittedName && submittedName !== body.id) value.display_name = submittedName
    records.push(value)
  } else if (url.pathname.startsWith('/api/settings/model-config/')) {
    configRequests.push(url.searchParams.get('tenant_id'))
    value = { temperature: { supported: false }, reasoning: { supported: false } }
  } else if (method !== 'GET') {
    throw new Error('Unexpected mutation: ' + method + ' ' + url.pathname)
  }
  return new Response(JSON.stringify(value), {
    status: method === 'POST' ? 201 : 200,
    headers: { 'Content-Type': 'application/json' },
  })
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

function button(label, scope = document) {
  return [...scope.querySelectorAll('button')]
    .find(element => element.textContent.trim() === label)
}

function field(label, scope = document) {
  return [...scope.querySelectorAll('span')]
    .find(element => element.textContent.trim() === label)
    ?.parentElement.querySelector('input')
}

let root = createRoot(document.getElementById('root'))
function renderPage() {
  root.render(
    <MemoryRouter initialEntries={['/agents']}>
      <AuthProvider><AgentConfigurations /></AuthProvider>
    </MemoryRouter>,
  )
}

async function verify() {
  await waitFor(() => document.querySelector('[data-preselect="planner"]'), 'Source did not load')
  const original = document.querySelector('[data-preselect="planner"]')
  original.querySelector('button').click()
  await waitFor(() => button('Clone', original), 'Source did not expand')
  if (tenantScope) {
    await waitFor(() => configRequests.length > 0, 'Model settings were not loaded')
    assert(configRequests.every(tenant => tenant === 'tenant-b'), 'Root read model settings outside the agent tenant')
    result.textContent = 'PASS: root loads model settings for the edited agent tenant'
    return
  }
  button('Clone', original).click()
  await waitFor(() => document.querySelector('input[placeholder="e.g. Chat Agent"]'), 'Clone form did not open')
  let input = document.querySelector('input[placeholder="e.g. Chat Agent"]')
  assert(input.value === 'Copy of Planner', 'Clone Name differs from its heading: ' + input.value)
  let cloneId = document.querySelector('input[placeholder="auto-filled from name"]').value
  assert(/^planner_copy_[a-z0-9]+$/.test(cloneId), 'Clone lost its unique technical ID')
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  if (!keepDefault) {
    setValue.call(input, nestedClone ? 'Sales Analyst' : label)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await waitFor(
      () => input.closest('[data-preselect]').dataset.preselect === (nestedClone ? 'Sales Analyst' : label),
      'Expected agent did not reach the form',
    )
    assert(input.closest('[data-preselect]').querySelector('input[placeholder="auto-filled from name"]').value === cloneId, 'Renaming changed the clone ID')
  }
  if (customIdOnly) {
    const idInput = input.closest('[data-preselect]').querySelector('input[placeholder="auto-filled from name"]')
    setValue.call(idInput, 'sales_analyst')
    idInput.dispatchEvent(new Event('input', { bubbles: true }))
    await waitFor(() => idInput.value === 'sales_analyst', 'Custom ID did not reach the form')
  }
  if (nestedClone) {
    const parentDraft = input.closest('[data-preselect]')
    const parentId = cloneId
    button('Clone', parentDraft).click()
    await waitFor(
      () => document.querySelectorAll('input[placeholder="e.g. Chat Agent"]').length === 2,
      'Nested clone form did not open',
    )
    input = document.querySelector('input[placeholder="e.g. Chat Agent"]')
    cloneId = input.closest('[data-preselect]').querySelector('input[placeholder="auto-filled from name"]').value
    assert(input.value === label, 'Nested clone lost its copied label')
    assert(cloneId.startsWith(parentId + '_copy_'), 'Nested clone ID did not derive from its parent: ' + cloneId)
    assert(parentDraft.querySelector('input[placeholder="e.g. Chat Agent"]').value === 'Sales Analyst', 'Cloning changed the parent draft name')
    assert(parentDraft.querySelector('input[placeholder="auto-filled from name"]').value === parentId, 'Cloning changed the parent draft ID')
  }
  const draft = input.closest('[data-preselect]')
  button('Create', draft).click()
  await waitFor(() => posts.length === 1, 'Create did not submit a request')
  const expectedId = customIdOnly ? 'sales_analyst' : cloneId
  assert(posts[0].name === label, 'POST lost the visible name: ' + posts[0].name)
  assert(posts[0].id === expectedId, 'POST changed the generated technical identifier')
  assert(posts[0].display_name === label, 'POST retained stale display_name: ' + posts[0].display_name)
  assert(!('_autoId' in posts[0]), 'POST leaked the draft ID policy')
  assert(source.name === 'planner' && source.display_name === 'Planner', 'Renaming the copy changed its source')
  await waitFor(() => !draft.isConnected || !button('Create', draft), 'Create did not finish')

  const readsBeforeReload = listReads
  root.unmount()
  root = createRoot(document.getElementById('root'))
  renderPage()
  await waitFor(
    () => listReads > readsBeforeReload && document.querySelector('[data-preselect="' + expectedId + '"]'),
    'Saved copy did not load after remount',
  )
  const saved = document.querySelector('[data-preselect="' + expectedId + '"]')
  assert(saved.querySelector('button').textContent.includes(label), 'Reloaded card has the wrong display name')
  saved.querySelector('button').click()
  await waitFor(() => saved.querySelector('input'), 'Saved copy did not expand')
  const savedName = field('Name', saved)
  assert(savedName, 'Saved copy has no Name field')
  assert(savedName.value === label, 'Saved copy Name shows its technical ID: ' + savedName.value)
  setValue.call(savedName, label + ' Updated')
  savedName.dispatchEvent(new Event('input', { bubbles: true }))
  await waitFor(() => savedName.value === label + ' Updated', 'Saved copy Name cannot edit its display label')
  if (!keepDefault && !nestedClone) {
    assert(!saved.querySelector('button').textContent.includes('Copy of'), 'Reloaded card kept the inherited label')
  }
  assert(document.querySelector('[data-preselect="planner"]'), 'Source disappeared after copying')
  result.dataset.status = 'passed'
  result.textContent = 'PASS: copy, rename to ' + label + ', POST and reload'
}

renderPage()
verify().catch(error => {
  result.dataset.status = 'failed'
  result.textContent = 'FAIL: ' + error.message
})
