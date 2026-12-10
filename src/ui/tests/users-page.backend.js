const params = new URLSearchParams(window.location.search)
export const asTenantAdmin = params.has('tenantAdmin')
export const show = params.get('show')
const failFirstList = params.has('failList') || show === 'failed'

export const requests = []
export const notices = []
window.addEventListener('app-notify', (event) => notices.push(event.detail))

export const people = [
  { id: 'u-root', email: 'root@appfactory.local', name: 'Root Admin', role: 'root', tenant_id: '__default__', enabled: true, created_at: '2026-03-15T08:30:00Z', last_login: '2026-10-15T08:30:00Z' },
  { id: 'u-anna', email: 'anna@acme.example', name: 'Anna Petrova', role: 'tenant_admin', tenant_id: 'acme', enabled: true, created_at: '2026-06-10T09:00:00Z', last_login: '2026-10-14T16:05:00Z' },
  { id: 'u-boris', email: 'boris@acme.example', name: 'Boris Ivanov', role: 'developer', tenant_id: 'acme', enabled: false, created_at: '2026-08-22T14:15:00Z', last_login: null },
  { id: 'u-vera', email: 'vera@AppFactory.local', name: 'AppFactory Viewer', role: 'viewer', tenant_id: 'acme', enabled: true, created_at: null, last_login: '2026-10-01T10:00:00Z' },
  { id: 'u-ops', email: 'ops@acme.example', name: 'Ops Root', role: 'root', tenant_id: 'acme', enabled: true, created_at: '2026-04-09T10:12:00Z', last_login: '2026-09-30T12:00:00Z' },
  { id: 'u-long', email: 'viewer_smoke380_20261001201237@smoke.local', name: 'Smoke Viewer Account Long', role: 'viewer', tenant_id: 'smoke380_20261001201237', enabled: true, created_at: '2026-10-01T18:40:00Z', last_login: '2026-10-01T18:40:12Z' },
]
const tenants = [
  { id: '__default__', name: 'Platform team' },
  { id: 'acme', name: 'Acme' },
  { id: 'AppFactory_demo', name: 'AppFactory demo' },
]
export const viewer = asTenantAdmin
  ? { user_id: 'u-anna', email: 'anna@acme.example', name: 'Anna Petrova', role: 'tenant_admin', tenant_id: 'acme' }
  : { user_id: 'u-root', email: 'root@appfactory.local', name: 'Root Admin', role: 'root', tenant_id: '__default__' }

const LEVEL = { viewer: 0, developer: 1, tenant_admin: 2, root: 3 }
let listCalls = 0

function json(value, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
}

function visible() {
  return asTenantAdmin ? people.filter((person) => person.tenant_id === viewer.tenant_id) : people
}

async function fakeFetch(input, options = {}) {
  const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
  const method = (options.method || 'GET').toUpperCase()
  const body = options.body ? JSON.parse(options.body) : null
  requests.push({ method, path: url.pathname, body })
  const userMatch = url.pathname.match(/^\/api\/auth\/users\/([^/]+)(\/reset-password)?$/)

  if (url.pathname === '/api/auth/me') return json(viewer)
  if (url.pathname === '/api/tenants/' && method === 'GET') return json(tenants)
  if (url.pathname === '/api/auth/users' && method === 'GET') {
    listCalls += 1
    if (show === 'loading') return new Promise(() => {})
    if (failFirstList && listCalls === 1) return json({ detail: 'Database unavailable' }, 500)
    return json(show === 'empty' ? [] : visible())
  }
  if (url.pathname === '/api/auth/users' && method === 'POST') {
    if (people.some((person) => person.email === body.email)) return json({ detail: `Email '${body.email}' already registered` }, 409)
    if (body.role === 'tenant_admin' && viewer.role !== 'root') return json({ detail: 'Only root can create tenant_admin users' }, 403)
    const created = { id: `u-${people.length + 1}`, created_at: '2026-10-16T12:00:00Z', last_login: null, ...body, tenant_id: body.tenant_id || viewer.tenant_id }
    delete created.password
    people.push(created)
    return json(created, 201)
  }
  if (userMatch && userMatch[2] && method === 'POST') return json({ detail: 'Password reset successfully' })
  if (userMatch && method === 'PUT') {
    const person = people.find((item) => item.id === userMatch[1])
    if (person.id === 'u-vera') return json({ detail: 'Storage is read-only' }, 503)
    if (body.role && LEVEL[body.role] > LEVEL[viewer.role]) return json({ detail: `Cannot assign role higher than your own (${viewer.role})` }, 403)
    Object.assign(person, body)
    return json({ ...person })
  }
  if (userMatch && method === 'DELETE') {
    people.splice(people.findIndex((item) => item.id === userMatch[1]), 1)
    return json(null, 204)
  }
  throw new Error(`Unexpected request: ${method} ${url.pathname}`)
}

export function installFakeBackend() {
  localStorage.setItem('access_token', 'stand-token')
  window.fetch = fakeFetch
}
