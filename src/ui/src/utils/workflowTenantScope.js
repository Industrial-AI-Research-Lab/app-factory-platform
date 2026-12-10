export const SYSTEM_TENANT_ID = '__system__'
export const ROOT_TENANT_ID = '__root__'

const workflowId = wf => wf._id || wf.id

export function workflowScopeQuery(scope) {
  if (scope?.all) return '?all_tenants=true'
  const tenants = (scope?.tenants || []).filter(Boolean)
  if (tenants.length === 0) return ''
  return `?${tenants.map(t => `tenant_id=${encodeURIComponent(t)}`).join('&')}`
}

export function scopeWithTenant(scope, tenantId) {
  if (!tenantId || scope?.all) return scope
  const tenants = scope?.tenants || []
  return tenants.includes(tenantId) ? scope : { ...scope, tenants: [...tenants, tenantId] }
}

export function toggleScopeTenant(scope, tenantId, ownTenantId) {
  const picked = scope?.tenants?.length ? scope.tenants : [ownTenantId]
  const next = picked.includes(tenantId) ? picked.filter(t => t !== tenantId) : [...picked, tenantId]
  return next.length ? { ...scope, tenants: next } : scope
}

export function scopeSpansOtherTenants(scope, ownTenantId) {
  if (scope?.all) return true
  return (scope?.tenants || []).some(t => t !== ownTenantId)
}

export function scopeIncludesTenant(scope, tenantId, ownTenantId) {
  if (scope?.all) return true
  const picked = scope?.tenants?.length ? scope.tenants : [ownTenantId]
  return picked.includes(tenantId)
}

export function tenantScopeLabel(scope, ownTenantId) {
  if (scope?.all) return 'All tenants'
  const tenants = (scope?.tenants || []).filter(Boolean)
  return (tenants.length ? tenants : [ownTenantId]).join(', ')
}

export function tenantPickerOptions(registryTenants, ownTenantId) {
  const options = (registryTenants || [])
    .filter(t => t?.id && t.id !== SYSTEM_TENANT_ID)
    .map(t => ({ id: t.id, label: t.name && t.name !== t.id ? `${t.name} (${t.id})` : t.id }))
  if (ownTenantId && !options.some(o => o.id === ownTenantId)) {
    options.unshift({ id: ownTenantId, label: ownTenantId })
  }
  // __system__ is not in the tenant registry, yet root picks it like any tenant.
  return [...options, { id: SYSTEM_TENANT_ID, label: `system (${SYSTEM_TENANT_ID})` }]
}

export function workflowTenantLabel(tenantId) {
  if (tenantId === SYSTEM_TENANT_ID) return 'system'
  if (tenantId === ROOT_TENANT_ID) return 'root'
  return tenantId || 'no tenant'
}

export function findDuplicateDisplayName(workflows, { name, tenantId, excludeId }) {
  return (workflows || []).find(wf =>
    workflowId(wf) !== excludeId
    && (wf.tenant_id ?? null) === (tenantId ?? null)
    && (wf.display_name || wf.name) === name,
  ) || null
}

export function pickLaunchWorkflowId(workflows, storedId) {
  const list = Array.isArray(workflows) ? workflows : []
  if (typeof storedId === 'string' && list.some(wf => workflowId(wf) === storedId)) return storedId
  const chosen = list.find(wf => wf.is_default) || list[0]
  return chosen ? workflowId(chosen) : null
}
