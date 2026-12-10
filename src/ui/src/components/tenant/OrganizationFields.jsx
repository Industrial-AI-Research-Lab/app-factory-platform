import { Button, Checkbox, Field, Input, PasswordInput, Select } from '../ui'
import ModelPicker from '../ModelPicker'
import AssistantModelField from './AssistantModelField'
import { maskBrand } from '../../utils/brand'
import { eligibleAdministrators, gatewayChanges, userId } from './organizationDraft'
import { GATEWAY_NAMES } from './organizations'
import TenantCatalogStatus from './TenantCatalogStatus'
import { useTranslation } from '../../localization/useTranslation'

const section = 'space-y-4 border-t border-hairline pt-6'

export default function OrganizationFields({ draft, creating }) {
  const t = useTranslation()
  const { form, update, errors, state } = draft
  const candidates = eligibleAdministrators(state.users, state.tenant?.id)
  const selectedNames = candidates.filter(user => form.administrators.includes(userId(user))).map(user => user.name || user.email).join(', ')
  const gateway = (field, value) => update('gateway', { ...form.gateway, [field]: value })
  const admin = (field, value) => update('admin', { ...form.admin, [field]: value })
  const gatewayDirty = !!gatewayChanges(form)
  return <>
    <section className="space-y-4"><h2 className="text-sm font-medium">{t('adminUi.organizationBasicInformation')}</h2>
      <Field label={t('adminUi.organizationName')} required error={errors.name && t(errors.name)}><Input name="organization_name" value={form.name} maxLength={255} onChange={event => update('name', event.target.value)} /></Field>
      {creating ? <div className="space-y-4">
        <Checkbox label={t('adminUi.createOrganizationAdmin')} checked={form.newAdmin} onChange={event => update('newAdmin', event.target.checked)} />
        {form.newAdmin && <>
          <Field label={t('adminUi.administratorName')} required error={errors.admin_name && t(errors.admin_name)}><Input name="admin_name" value={form.admin.name} onChange={event => admin('name', event.target.value)} /></Field>
          <Field label={t('adminUi.administratorEmail')} required error={errors.admin_email && t(errors.admin_email)}><Input name="admin_email" type="email" autoComplete="off" value={form.admin.email} onChange={event => admin('email', event.target.value)} /></Field>
          <Field label={t('adminUi.administratorPassword')} required error={errors.admin_password && t(errors.admin_password)}><PasswordInput name="admin_password" autoComplete="new-password" value={form.admin.password} onChange={event => admin('password', event.target.value)} /></Field>
        </>}
      </div> : <div className="space-y-1.5">
        <h3 className="text-sm font-medium">{t('adminUi.organizationAdmin')}</h3>
        <details className="rounded-lg border border-hairline">
          <summary className="cursor-pointer px-3 py-2.5 text-sm">{maskBrand(selectedNames) || t('adminUi.administratorUnassigned')}</summary>
          <div className="space-y-3 border-t border-hairline p-3">
            {!candidates.length && <p className="text-sm text-ash">{t('adminUi.organizationHasNoUsers')}</p>}
            {candidates.map(user => {
              const id = userId(user)
              const checked = form.administrators.includes(id)
              return <div key={id} className="space-y-2">
                <Checkbox label={maskBrand(user.name || user.email || id)} checked={checked} onChange={event => update('administrators', event.target.checked ? [...form.administrators, id] : form.administrators.filter(value => value !== id))} />
                {!checked && user.role === 'tenant_admin' && <Field label={t('adminUi.newRole', { value1: maskBrand(user.name || user.email || id) })}><Select value={form.demotions[id] || ''} onChange={event => update('demotions', { ...form.demotions, [id]: event.target.value })}><option value="">{t('adminUi.organizationFields.selectRole')}</option><option value="developer">{t('adminUi.developerRole')}</option><option value="viewer">{t('adminUi.viewerRole')}</option></Select></Field>}
              </div>
            })}
          </div>
        </details>
        {errors.administrators && <p role="alert" className="text-xs text-danger">{t(errors.administrators)}</p>}
      </div>}
    </section>
    <section className={section}><h2 className="text-sm font-medium">{t('adminUi.organizationStatus')}</h2><Checkbox label={t('adminUi.organizationStatusEnabled')} checked={form.enabled} onChange={event => update('enabled', event.target.checked)} /></section>
    <section className={section} aria-label={t('adminUi.providerConfiguration')}><h2 className="text-sm font-medium">{t('adminUi.providerConfiguration')}</h2>
      <Field label={t('adminUi.provider')}><Select name="gateway_type" value={form.gateway.type} onChange={event => gateway('type', event.target.value)}>{Object.entries(GATEWAY_NAMES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</Select></Field>
      <Field label={form.gateway.type === 'bifrost' ? t('adminUi.virtualKey') : t('adminUi.providerApiKey')} error={errors.api_key && t(errors.api_key)} helper={form.connection ? t('adminUi.organizationRetainKey') : t('adminUi.organizationKeySavedWithSettings')}><PasswordInput name="gateway_key" autoComplete="new-password" maxLength={4096} placeholder={form.connection?.api_key_masked || ''} value={form.gateway.api_key} onChange={event => gateway('api_key', event.target.value)} /></Field>
      <Field label="URL" error={errors.base_url && t(errors.base_url)} helper={form.connection?.type === 'bifrost' && !form.connection.base_url ? t('adminUi.organizationRetainBifrost') : ['openai', 'openrouter'].includes(form.gateway.type) ? t('adminUi.organizationProviderDefaultUrl') : t('adminUi.gatewayUrlHelper')}><Input name="gateway_url" value={form.gateway.base_url} maxLength={2048} onChange={event => gateway('base_url', event.target.value)} /></Field>
      <TenantCatalogStatus connection={form.connection} />
    </section>
    <section className={section}><h2 className="text-sm font-medium">{t('adminUi.organizationDefaultModel')}</h2>
      <div className="flex flex-wrap gap-2"><Button variant="secondary" size="sm" disabled={draft.previewing} onClick={draft.previewCatalog}>{draft.previewing ? t('adminUi.loadingCatalog') : t('adminUi.testConnection')}</Button>
        {form.connection && <Button variant="secondary" size="sm" disabled={gatewayDirty || draft.previewing} onClick={draft.refreshCatalog}>{t('adminUi.refreshModelCatalog')}</Button>}
      </div>
      {draft.preview && <p role="status" className="text-xs text-ash">{t('adminUi.catalogPreview')}</p>}
      {gatewayDirty && !draft.preview ? <p className="text-sm text-ash">{t('adminUi.testConnectionToSelectModel')}</p> : <ModelPicker key={draft.revision} inline tenantId={state.tenant?.id} previewModels={draft.preview || (!state.tenant ? [] : undefined)} value={form.default_model} onChange={value => update('default_model', value)} />}
      {form.default_model && <Button variant="ghost" size="sm" onClick={() => update('default_model', '')}>{t('adminUi.clearModelSelection')}</Button>}
    </section>
    {state.tenant && !gatewayDirty && <AssistantModelField key={draft.revision} tenantId={state.tenant.id} value={form.assistant_model} enabled={form.assistant_enabled} onEnabledChange={value => update('assistant_enabled', value)} onChange={value => update('assistant_model', value)} />}
    <section className={section}><h2 className="text-sm font-medium">{t('adminUi.organizationLimits')}</h2>
      <Checkbox label={t('adminUi.unlimitedConcurrentProjects')} checked={form.unlimited} onChange={event => update('unlimited', event.target.checked)} />
      {!form.unlimited && <Field label={t('adminUi.organizationMaxConcurrentProjects')} error={errors.max_concurrent_projects && t(errors.max_concurrent_projects)}><Input name="max_concurrent_projects" type="number" min="1" step="1" value={form.max_concurrent_projects} onChange={event => update('max_concurrent_projects', event.target.value)} /></Field>}
    </section>
  </>
}
