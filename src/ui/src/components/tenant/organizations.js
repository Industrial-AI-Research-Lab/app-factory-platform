export const GATEWAY_NAMES = { bifrost: 'Bifrost', litellm: 'LiteLLM', openai: 'OpenAI', openrouter: 'OpenRouter' }

export function administratorNames(users, tenantId) {
  return users?.filter(user => user.tenant_id === tenantId && user.role === 'tenant_admin')
    .map(user => user.name || user.email || user.user_id).filter(Boolean).join(', ') ?? null
}

export function filterOrganizations(tenants, view, users) {
  const query = view.query.trim().toLocaleLowerCase()
  return tenants.filter(tenant => {
    if (view.status === 'enabled' && tenant.enabled === false) return false
    if (view.status === 'disabled' && tenant.enabled !== false) return false
    const terms = [tenant.name, tenant.id, users ? administratorNames(users, tenant.id) : '']
    return !query || terms.some(term => String(term || '').toLocaleLowerCase().includes(query))
  })
}

export function projectLimit(t, settings) {
  if (!settings) return t('adminUi.organizationLimitUnavailable')
  return settings.max_concurrent_projects === null
    ? t('adminUi.organizationLimitUnlimited')
    : t('adminUi.organizationLimitNumber', { limit: settings.max_concurrent_projects ?? 5 })
}

export function gatewayName(t, connections) {
  if (!connections) return t('adminUi.organizationGatewayUnavailable')
  const active = connections.filter(connection => connection.enabled)
  if (!active.length) return t('adminUi.noGatewayLabel')
  if (active.length > 1) return t('adminUi.organizationGatewayAmbiguous')
  return GATEWAY_NAMES[active[0].type] || active[0].type
}
