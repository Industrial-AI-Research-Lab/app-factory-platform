import { TENANTS, makeCatalogue } from './workflow-picker-search.catalogue.js'

const params = new URLSearchParams(window.location.search)
export const asTenant = params.has('tenant')
export const failList = params.has('failList')
export const lateList = params.has('lateList')
export const listGate = { closed: false, waiting: [] }
const user = asTenant
  ? { user_id: 'u-urban', email: 'urban@example.com', role: 'developer', tenant_id: 'urban' }
  : { user_id: 'u-root', email: 'root@example.com', role: 'root', tenant_id: '__root__' }
export const records = makeCatalogue()
export const requests = []
export const writes = []

function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
}

function listFor(url) {
  if (user.role !== 'root') return records.filter(w => w.tenant_id === user.tenant_id)
  if (url.searchParams.get('all_tenants') === 'true') return records
  const picked = url.searchParams.getAll('tenant_id')
  return records.filter(w => (picked.length ? picked : [user.tenant_id]).includes(w.tenant_id))
}

async function fakeFetch(input, options = {}) {
  const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
  const method = (options.method || 'GET').toUpperCase()
  requests.push(`${method} ${url.pathname}${url.search}`)
  if (url.pathname === '/api/auth/me') return json(user)
  if (url.pathname === '/api/configurations/workflows/' && method === 'GET') {
    const heldFails = listGate.closed && await new Promise(resolve => listGate.waiting.push(resolve))
    return failList || heldFails ? json({ detail: 'Workflow storage is not available' }, 503) : json(listFor(url))
  }
  if (url.pathname === '/api/tenants/') return json(TENANTS.map(id => ({ id, name: id })))
  const saved = url.pathname.match(/^\/api\/configurations\/workflows\/([^/]+)$/)
  if (saved && method === 'PUT') {
    const { name, ...body } = JSON.parse(options.body)
    writes.push(`PUT ${saved[1]}`)
    const record = records.find(w => w.id === saved[1])
    Object.assign(record, body, { display_name: name })
    return json(record)
  }
  if (method !== 'GET') {
    writes.push(`${method} ${url.pathname}`)
    throw new Error(`Unexpected request: ${method} ${url.pathname}`)
  }
  return json(url.pathname === '/api/openapi.json' ? {} : [])
}

export function installFakeBackend() {
  localStorage.setItem('access_token', 'stand-token')
  window.fetch = fakeFetch
}
