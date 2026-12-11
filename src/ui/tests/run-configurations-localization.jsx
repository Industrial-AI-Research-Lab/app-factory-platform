import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../src/hooks/useAuth'
import RunConfigurations from '../src/pages/RunConfigurations'
import { PreferencesProvider } from '../src/preferences/PreferencesProvider'
import '../src/index.css'

let record = {
  _id: 'runtime', name: 'AppFactory Runtime', description: 'AppFactory description',
  tenant_id: 'tenant-b',
  agent_configs: { agent: { model: 'provider/model' } },
}
let failingMethod = 'GET'
let duplicateName = false
const failures = { detail: 'AppFactory internal detail' }
const notices = []
const confirms = []
const saves = []
const configTenants = []

localStorage.setItem('access_token', 'stand-token')
window.addEventListener('app-notify', event => notices.push(event.detail))
window.confirm = text => { confirms.push(text); return true }
window.fetch = async (input, { method = 'GET', body } = {}) => {
  const { pathname, searchParams } = new URL(typeof input === 'string' ? input : input.url, location.origin)
  if (pathname === '/api/auth/me') return Response.json({ user_id: 'root', role: 'root', tenant_id: '__root__' })
  if (pathname.startsWith('/api/settings/model-config/')) {
    configTenants.push(searchParams.get('tenant_id'))
    return Response.json(failures, { status: 503 })
  }
  if (!pathname.startsWith('/api/configurations/run-configurations/')) return Response.json([])
  if (method === 'PUT' && duplicateName) {
    return Response.json({ detail: "Run configuration with name 'AppFactory Runtime' already exists for tenant '__root__'" }, { status: 409 })
  }
  if (method === failingMethod) return Response.json(failures, { status: 503 })
  if (method === 'PUT') {
    saves.push(JSON.parse(body))
    record = { ...record, ...saves.at(-1) }
    return Response.json(record)
  }
  if (method === 'DELETE') {
    record = null
    return new Response(null, { status: 204 })
  }
  return Response.json(record ? [record] : [])
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function waitFor(predicate, message) {
  const deadline = performance.now() + 6000
  while (!predicate()) {
    if (performance.now() > deadline) throw new Error(message)
    await new Promise(resolve => requestAnimationFrame(resolve))
  }
}

const button = title => [...document.querySelectorAll('button')].find(node => node.textContent.trim() === title)
const notify = title => notices.find(notice => notice.title === title)
async function click(title) {
  await waitFor(() => button(title) && !button(title).disabled, `Action ${title} is unavailable`)
  button(title).click()
}

async function verify() {
  createRoot(document.getElementById('root')).render(
    <MemoryRouter><AuthProvider><PreferencesProvider><RunConfigurations /></PreferencesProvider></AuthProvider></MemoryRouter>,
  )
  await waitFor(() => notify('Load failed'), 'The load failure was not reported')
  failingMethod = null
  await click('Refresh')
  await waitFor(() => document.body.textContent.includes('AppFactory Runtime'), 'The list did not display the run configuration')
  await waitFor(() => document.body.textContent.includes('Could not load model settings.'), 'The model request failure was not shown')
  assert(configTenants.every(tenant => tenant === 'tenant-b'), 'Root read model settings outside the run configuration tenant')
  assert(document.body.textContent.includes('AppFactory description'), 'The display name and description must apply branding')
  assert([...document.querySelectorAll('input')].some(field => field.value === 'AppFactory Runtime'), 'The editable name must retain the original value')
  assert(!document.body.textContent.includes('AppFactory internal detail'), 'The model error exposed raw detail')

  failingMethod = 'PUT'
  await click('Save')
  await waitFor(() => notify('Save failed'), 'The save failure was not reported')
  failingMethod = null
  duplicateName = true
  const beforeConflict = notices.length
  await click('Save')
  await waitFor(() => notices.length > beforeConflict, 'The duplicate name was not reported')
  assert(notices.at(-1).title === 'Save failed' && notices.at(-1).message?.includes("name 'AppFactory Runtime' already exists"), 'The save notice lost the duplicate name')
  duplicateName = false
  await click('Save')
  await waitFor(() => notify('Saved'), 'The successful save was not reported')
  assert(saves[0].name === 'AppFactory Runtime', 'The saved name was rewritten')
  assert(notify('Saved').message === '"AppFactory Runtime" saved', 'The save toast did not use the display name')

  failingMethod = 'DELETE'
  await click('Delete')
  await waitFor(() => notify('Delete failed'), 'The delete failure was not reported')
  assert(confirms[0] === 'Delete run configuration "AppFactory Runtime"?', 'The delete prompt did not use the display name')
  assert(notices.every(notice => !notice.message?.includes('AppFactory internal detail')), 'An operation failure exposed raw detail')

  Object.defineProperty(navigator, 'languages', { configurable: true, value: ['zh-CN'] })
  window.dispatchEvent(new Event('languagechange'))
  await waitFor(() => button('删除') && document.body.textContent.includes('运行配置'), 'The run configuration screen did not switch to Chinese')
  await waitFor(() => document.body.textContent.includes('无法加载模型设置。'), 'The existing model error did not update to Chinese')
  failingMethod = null
  await click('删除')
  await waitFor(() => notify('已删除'), 'The delete result was not localized')
  assert(notify('已删除').message === '已删除“AppFactory Runtime”', 'The localized delete toast did not use the display name')
  document.getElementById('result').textContent = 'PASS: run configuration display, errors, save, delete and language switching'
}

verify().catch(error => { document.getElementById('result').textContent = `FAIL: ${error.message}` })
