export function modelConfigUrl(model, tenantId) {
  const path = String(model).split('/').map(encodeURIComponent).join('/')
  const query = tenantId ? `?tenant_id=${encodeURIComponent(tenantId)}` : ''
  return `/settings/model-config/${path}${query}`
}
