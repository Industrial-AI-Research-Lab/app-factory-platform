import { connectionPayload } from './tenantLlmConnection.js'

export const userId = user => user.id || user.user_id
export const eligibleAdministrators = (users, tenantId) => (users || []).filter(user => user.tenant_id === tenantId && ['viewer', 'developer', 'tenant_admin'].includes(user.role))

export function createOrganizationDraft(tenant, settings = {}, connection = null, users = []) {
  const limit = Object.hasOwn(settings, 'max_concurrent_projects') ? settings.max_concurrent_projects : 5
  const baseline = {
    default_model: settings.default_model || '', max_concurrent_projects: limit,
    assistant_model: settings.assistant_model || null,
    assistant_enabled: settings.assistant_enabled === true,
    plugins: settings.plugins || {},
  }
  return {
    id: tenant?.id || `tenant_${crypto.randomUUID().replaceAll('-', '')}`, name: tenant?.name || '', enabled: tenant?.enabled ?? true,
    default_model: baseline.default_model, max_concurrent_projects: String(limit ?? 5), unlimited: !tenant || limit === null,
    assistant_model: baseline.assistant_model,
    assistant_enabled: baseline.assistant_enabled,
    plugins: baseline.plugins, originalSettings: structuredClone(baseline),
    connection, gateway: { type: connection?.type || 'bifrost', base_url: connection?.base_url || '', api_key: '' },
    administrators: eligibleAdministrators(users, tenant?.id).filter(user => user.role === 'tenant_admin').map(userId),
    demotions: {}, newAdmin: false, admin: { name: '', email: '', password: '' },
  }
}

export function organizationSettings(form) {
  const settings = { default_model: form.default_model || null, assistant_model: form.assistant_model || null, assistant_enabled: form.assistant_enabled === true, max_concurrent_projects: form.unlimited ? null : Number(form.max_concurrent_projects), plugins: form.plugins }
  const original = { ...form.originalSettings, default_model: form.originalSettings.default_model || null, assistant_model: form.originalSettings.assistant_model || null, assistant_enabled: form.originalSettings.assistant_enabled === true }
  return Object.fromEntries(Object.entries(settings).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(original[key])))
}

export function administratorChanges(users, tenantId, selected, demotions) {
  return eligibleAdministrators(users, tenantId).flatMap(user => {
    const id = userId(user)
    if (selected.includes(id)) return user.role === 'tenant_admin' ? [] : [{ id, role: 'tenant_admin' }]
    if (user.role !== 'tenant_admin') return []
    if (!['viewer', 'developer'].includes(demotions[id])) throw new Error('adminUi.organizationDemoteRole')
    return [{ id, role: demotions[id] }]
  })
}

export function gatewayChanges(form) {
  const configured = form.connection || form.gateway.api_key.trim() || form.gateway.base_url.trim()
  return configured ? connectionPayload(form.gateway, form.connection) : null
}

export function validateOrganization(form, creating = false) {
  const errors = {}
  if (!form.name.trim()) errors.name = 'adminUi.organizationEnterName'
  if (creating && !/^[a-z][a-z0-9_]{1,63}$/.test(form.id.trim())) errors.id = 'adminUi.organizationIdFormat'
  if (!form.unlimited && (!form.max_concurrent_projects.trim() || !Number.isSafeInteger(Number(form.max_concurrent_projects)) || Number(form.max_concurrent_projects) < 1)) errors.max_concurrent_projects = 'adminUi.organizationLimitFormat'
  if (gatewayChanges(form)) {
    const { type, base_url: url, api_key: key } = form.gateway
    const hiddenUrl = form.connection?.type === 'bifrost' && !form.connection.base_url && type === 'bifrost' && !url.trim()
    if (['bifrost', 'litellm'].includes(type) && !url.trim() && !hiddenUrl) errors.base_url = 'adminUi.enterGatewayUrl'
    if (url.trim()) {
      try { const parsed = new URL(url.trim()); if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error() }
      catch { errors.base_url = 'adminUi.gatewayUrlNoCredentials' }
    }
    if (!form.connection && !key.trim()) errors.api_key = 'adminUi.enterApiKey'
    if (key.includes('***') || key.includes('•••')) errors.api_key = 'adminUi.enterUnmaskedKey'
  }
  if (form.newAdmin) {
    if (!form.admin.name.trim()) errors.admin_name = 'adminUi.organizationAdminNameRequired'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.admin.email.trim())) errors.admin_email = 'adminUi.organizationAdminEmailRequired'
    if (form.admin.password.length < 8) errors.admin_password = 'adminUi.passwordMinimum'
  }
  return errors
}
