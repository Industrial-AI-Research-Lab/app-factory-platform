import { connection, installBackend, params } from './tenant-llm.backend.js'

export const tenants = [
  { id: 'acme', name: 'Acme Corporation', enabled: true },
  { id: 'tech', name: 'Tech Innovations', enabled: true },
  { id: 'digital', name: 'Digital Solutions', enabled: false },
  { id: '__system__', name: 'System organization', enabled: true },
]
export const writes = []
export const settings = Object.fromEntries(tenants.map((tenant, index) => [tenant.id, { default_model: '', max_concurrent_projects: index + 2, plugins: {} }]))
if (params.has('assistantToggle')) settings.acme.assistant_model = { connection_slug: 'system', model_id: 'test/model' }
export const flags = { failSettings: false }
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
const plugin = {
  name: 'context_compaction',
  config_schema: {
    type: 'object',
    properties: { compact_at_percent_full: { type: 'integer' } },
    additionalProperties: false,
  },
}

export function installOrganizationsBackend() {
  installBackend()
  if (params.has('pluginValidation')) {
    settings.acme.plugins = { [plugin.name]: { enabled: true, compact_at_percent_full: 80 } }
  }
  const catalog = params.get('catalog')
  if (connection && catalog) Object.assign(connection, { catalog_status: catalog === 'stale' ? 'ready' : catalog, catalog_stale: catalog === 'stale', catalog_error: null })
  const gatewayFetch = window.fetch
  window.fetch = async (input, options = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
    const path = url.pathname
    const method = options.method || 'GET'
    const body = options.body ? JSON.parse(options.body) : null
    if (method !== 'GET') writes.push({ path, method, body })
    if (path === '/api/settings/plugins' && params.has('pluginValidation')) return json({ plugins: [plugin] })
    if (path === '/api/tenants/llm-catalog-preview') return json({ models: [{ id: 'draft/model', name: 'Draft model', provider: 'Draft', is_reasoning: null, input_price: 0, output_price: 0, input_price_source: 'provider', output_price_source: 'unknown', is_free: true }] })
    if (path === '/api/auth/me') return json({ user_id: 'root', role: 'root', tenant_id: '__root__', name: 'Анна Смирнова' })
    if (path === '/api/auth/users') return params.get('show') === 'metadataError' ? json({ detail: 'Users unavailable' }, 503) : json([
      { user_id: 'ivan', tenant_id: 'acme', name: 'Иван Петров', role: 'tenant_admin' },
      { user_id: 'maria', tenant_id: 'tech', name: 'Мария Сидорова', role: 'tenant_admin' },
    ])
    if (path === '/api/tenants/') {
      if (method === 'GET') {
        if (params.get('show') === 'loading') return new Promise(() => {})
        if (params.get('show') === 'error') return json({ detail: 'Organizations unavailable' }, 503)
        return json(params.get('show') === 'empty' ? [] : tenants)
      }
      if (tenants.some(tenant => tenant.id === body.id)) return json({ detail: 'Tenant уже существует' }, 409)
      tenants.push({ ...body })
      settings[body.id] = { default_model: '', max_concurrent_projects: 5, plugins: {} }
      return json(body, 201)
    }
    const match = path.match(/^\/api\/tenants\/([^/]+)(\/settings)?$/)
    if (match) {
      const id = decodeURIComponent(match[1])
      if (match[2]) {
        if (params.get('show') === 'settingsError' || (method === 'PUT' && flags.failSettings)) return json({ detail: 'Settings unavailable' }, 503)
        if (method === 'PUT') Object.assign(settings[id], body)
        return json(settings[id])
      }
      const index = tenants.findIndex(tenant => tenant.id === id)
      if (method === 'DELETE') { tenants.splice(index, 1); return new Response(null, { status: 204 }) }
      if (method === 'PUT') Object.assign(tenants[index], body)
      return json(tenants[index])
    }
    if (path.endsWith('/llm-connections') && !path.includes('/acme/')) return json([])
    return gatewayFetch(input, options)
  }
}
