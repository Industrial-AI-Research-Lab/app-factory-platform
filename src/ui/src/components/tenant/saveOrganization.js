import { administratorChanges, gatewayChanges, organizationSettings, userId } from './organizationDraft.js'

export async function saveOrganization(form, state, api, progress = () => {}) {
  if (state.uncertain) {
    throw Object.assign(new Error('Organization save outcome is unknown'), { translationKey: 'adminUi.organizationSaveUncertain' })
  }
  if (!state.tenant) {
    progress('adminUi.organizationCreating')
    try { state.tenant = await api.create({ id: form.id.trim(), name: form.name.trim(), enabled: form.enabled }) }
    catch (error) { if (!error.status) state.uncertain = true; throw error }
    state.settings = { default_model: '', max_concurrent_projects: 5, plugins: {} }
  }
  const id = state.tenant.id
  const identity = Object.fromEntries(Object.entries({ name: form.name.trim(), enabled: form.enabled }).filter(([key, value]) => state.tenant[key] !== value))
  if (Object.keys(identity).length) {
    progress('adminUi.organizationSavingIdentity')
    state.tenant = await api.update(id, identity)
  }
  const draftGateway = { ...form.gateway, api_key: form.gateway.api_key === state.savedKey ? '' : form.gateway.api_key }
  const gateway = gatewayChanges({ ...form, gateway: draftGateway, connection: state.connection })
  if (gateway) {
    progress('adminUi.organizationSavingGateway')
    try { state.connection = await api.saveGateway(id, gateway, state.connection); state.savedKey = form.gateway.api_key }
    catch (error) { if (error.status === 409 || !error.status) state.uncertain = true; throw error }
    form = { ...form, gateway: { ...form.gateway, api_key: '' } }
  }
  const settings = organizationSettings({ ...form, originalSettings: { default_model: '', max_concurrent_projects: 5, plugins: {}, ...state.settings } })
  if (Object.keys(settings).length) {
    progress('adminUi.organizationSavingLimits')
    state.settings = await api.saveSettings(id, settings)
  }
  for (const change of administratorChanges(state.users, id, form.administrators, form.demotions)) {
    progress('adminUi.organizationSavingAdmins')
    const updated = await api.updateUser(change.id, { role: change.role })
    state.users = state.users.map(user => userId(user) === change.id ? updated : user)
  }
  if (form.newAdmin && !state.createdAdmin) {
    progress('adminUi.organizationCreatingAdmin')
    try {
      const created = await api.createUser({ name: form.admin.name.trim(), email: form.admin.email.trim(), password: form.admin.password, role: 'tenant_admin', tenant_id: id })
      state.createdAdmin = created
      state.users = [...state.users, created]
    } catch (error) { if (error.status === 409 || !error.status) state.uncertain = true; throw error }
  }
  progress('adminUi.changesSaved')
  return state
}
