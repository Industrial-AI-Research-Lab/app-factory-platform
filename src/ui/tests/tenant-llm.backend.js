export const params = new URLSearchParams(location.search)
export const requests = []
export const state = { saveFailure: null, refreshFailure: false, listFailure: false, modelFailure: false, generation: 0, pollFailures: params.has('pollRecovery') ? 2 : 0, pollFailureCount: 0, pollInitialReturned: false }
export let connection = {
  slug: 'legacy-bifrost', type: 'bifrost', base_url: 'https://gateway.example/v1', enabled: true,
  version: 3, api_key_configured: true, api_key_masked: '********',
  catalog_status: 'ready', catalog_updated_at: '2026-10-20T12:00:00Z', catalog_error: null, catalog_stale: false,
}
const show = params.get('show')
if (params.has('race') || params.has('raceSwitch') || params.has('slowReload') || params.has('pollRecovery')) connection.catalog_status = 'syncing'
if (show === 'empty' || params.has('create')) connection = null
if (show === 'hiddenUrl') delete connection.base_url
if (show === 'error') Object.assign(connection, { catalog_status: 'error', catalog_error: 'Gateway is unavailable. Check its URL and try again.' })
if (show === 'syncing') connection.catalog_status = 'syncing'
if (show === 'stale') connection.catalog_stale = true
if (show === 'idle') connection.catalog_status = 'idle'
if (show === 'disabled') connection.enabled = false
if (show === 'failList') state.listFailure = true
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
export function installBackend() {
  const token = `e30.${btoa(JSON.stringify({ exp: 4102444800 }))}.signature`
  localStorage.setItem('access_token', token)
  window.fetch = async (input, options = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
    const method = options.method || 'GET'
    const body = options.body ? JSON.parse(options.body) : null
    requests.push({ method, path: url.pathname, query: url.searchParams, body })
    if (url.pathname === '/api/auth/me') return json({ user_id: 'admin', role: params.has('root') ? 'root' : 'tenant_admin', tenant_id: params.has('root') ? '__default__' : 'acme' })
    if (url.pathname === '/api/auth/users') return json([])
    if (url.pathname === '/api/tenants/') return json([{ id: 'acme', name: 'Acme', enabled: true }])
    if (url.pathname.endsWith('/settings')) return json({ default_model: '', max_concurrent_projects: 2, plugins: {} })
    if (url.pathname.endsWith('/mcp-export-keys')) return json([])
    if (url.pathname === '/api/settings/plugins') return json([])
    if (url.pathname === '/api/settings/default-model') return json({ model_id: null })
    if (url.pathname === '/api/settings/models') {
      if (state.modelFailure) return json({ detail: 'Model catalog unavailable' }, 503)
      const catalog = params.has('pagination') ? Array.from({ length: 55 }, (_, index) => ({ id: `openai/page-${index}`, name: `Page model ${index}`, input_price: 1, output_price: 2, input_price_source: 'provider', output_price_source: 'provider' })) : [
        { id: 'openai/gateway-model', name: 'AppFactory Gateway Model', provider: 'openai', input_price: 0.25 + state.generation, output_price: 1, input_price_source: 'provider', output_price_source: 'openrouter_ref' },
        { id: 'openai/free', name: 'Free model', input_price: 0, output_price: 0, input_price_source: 'provider', output_price_source: 'provider', is_free: true },
        { id: 'openai/unknown', name: 'Unknown price', input_price: null, output_price: null, input_price_source: 'unknown', output_price_source: 'unknown' },
      ]
      const filtered = catalog.filter(model => model.name.toLowerCase().includes((url.searchParams.get('q') || '').toLowerCase()))
      const offset = Number(url.searchParams.get('offset') || 0)
      const limit = Number(url.searchParams.get('limit') || 50)
      const models = filtered.slice(offset, offset + limit)
      return json({ models, has_more: offset + models.length < filtered.length, returned_count: models.length, total_count: catalog.length, filtered_count: filtered.length })
    }
    if (url.pathname === '/api/tenants/acme/llm-connections') {
      if (method === 'GET') {
        if (params.has('pollRecovery') && !state.pollInitialReturned) {
          state.pollInitialReturned = true
          return json([connection])
        }
        if (state.pollFailureCount < state.pollFailures) {
          state.pollFailureCount += 1
          return json({ detail: 'Temporary gateway failure' }, 503)
        }
        if (params.has('pollRecovery')) connection = { ...connection, catalog_status: 'ready' }
        if (state.slowReload && !state.reloadStarted) {
          state.reloadStarted = true
          await new Promise(resolve => setTimeout(resolve, 3000))
        }
        if (state.reloadStarted) connection = { ...connection, catalog_status: 'ready' }
        if (state.concurrentEdit) connection = { ...connection, version: params.has('raceSwitch') ? 3 : 4, slug: params.has('raceSwitch') ? 'another' : connection.slug, base_url: 'https://other-admin.example/v1', catalog_status: 'ready' }
        if (show === 'loading') return new Promise(() => {})
        if (state.listFailure) return json({ detail: 'Gateway settings unavailable' }, 503)
        return json(connection ? [connection, ...(show === 'multiple' ? [{ ...connection, slug: 'another' }] : [])] : [])
      }
      if (method === 'POST') {
        connection = { ...body, version: 1, enabled: true, api_key_configured: true, api_key_masked: '********', catalog_status: 'ready' }
        delete connection.api_key
        return json(connection, 201)
      }
    }
    if (url.pathname === '/api/tenants/acme/llm-connections/legacy-bifrost' && method === 'PATCH') {
      if (state.holdSave) await new Promise(resolve => { state.releaseSave = resolve })
      if (params.has('raceSwitch')) return json({ detail: 'The edited connection was disabled' }, 404)
      if (state.saveFailure) return json({ detail: { code: state.saveStatus === 422 ? 'invalid_endpoint' : 'stale_version', message: state.saveFailure } }, state.saveStatus || 409)
      if (body.version !== connection.version) return json({ detail: { code: 'stale_version', message: 'Connection configuration version is stale' } }, 409)
      connection = { ...connection, ...body, version: connection.version + 1 }
      delete connection.api_key
      if (params.has('saveSyncError')) Object.assign(connection, { catalog_status: 'error', catalog_error: 'Catalog synchronization failed', sync: { status: 'error' } })
      return json(connection)
    }
    if (url.pathname.endsWith('/catalog/refresh')) {
      if (state.refreshFailure) {
        connection = { ...connection, catalog_status: 'error', catalog_error: 'Provider timeout' }
        return json({ detail: { code: 'catalog_sync_failed', message: 'Catalog synchronization failed' } }, 502)
      }
      state.generation += 1
      connection = { ...connection, catalog_status: 'ready', catalog_error: null, catalog_stale: false }
      return json({ status: 'ready', published: true, connection })
    }
    if (url.pathname === '/api/tenants/acme/llm-connections/legacy-bifrost') return json(connection)
    return json({ detail: `Unexpected fixture request: ${method} ${url.pathname}` }, 404)
  }
}
