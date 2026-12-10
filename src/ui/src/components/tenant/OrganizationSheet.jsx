import { useState } from 'react'
import { Button, LoadingState, Sheet } from '../ui'
import { useOrganizationDraft } from '../../hooks/useOrganizationDraft'
import { maskBrand } from '../../utils/brand'
import { SYSTEM_TENANTS } from '../../pages/tenantManagementUtils'
import OrganizationFields from './OrganizationFields'
import PluginsCard from './PluginsCard'
import { useTranslation } from '../../localization/useTranslation'

export default function OrganizationSheet({ tenant = null, api, onClose, onSaved, onDelete }) {
  const t = useTranslation()
  const draft = useOrganizationDraft(tenant, api, onSaved)
  const [pluginError, setPluginError] = useState(null)
  const creating = !tenant
  const blocked = draft.saving || draft.previewing
  return <Sheet open onClose={() => !blocked && onClose()} title={creating ? t('adminUi.createTenant') : t('adminUi.organizationSettings')} description={t('adminUi.organizationSettingsDescription')} error={draft.failure && maskBrand(draft.failure)} onSubmit={draft.submit}
    actions={<><Button variant="secondary" disabled={blocked} onClick={onClose}>{t('adminUi.closeOrganization')}</Button><Button type="submit" disabled={blocked || draft.loading || !!draft.loadError || !!pluginError || !draft.changed || draft.state.uncertain}>{draft.saving ? t('adminUi.savingOrganization') : creating && !draft.state.tenant ? t('adminUi.createTenant') : t('adminUi.saveOrganizationChanges')}</Button></>}>
    {draft.loading ? <LoadingState label={t('adminUi.loadingTenantSettings')} /> : draft.loadError ? <div role="alert" className="space-y-3 text-sm text-danger"><p>{maskBrand(draft.loadError)}</p><Button variant="secondary" onClick={draft.reload}>{t('adminUi.retryTenants')}</Button></div> : <fieldset disabled={blocked} className="space-y-6">
      <OrganizationFields draft={draft} creating={creating} />
      <details className="border-t border-hairline pt-6"><summary className="cursor-pointer text-sm font-medium">{t('adminUi.advancedSettings')}</summary><div className="mt-4 space-y-4">
        <PluginsCard plugins={draft.form.plugins} onChange={value => draft.update('plugins', value)} onErrorChange={setPluginError} />
        {tenant && <><p className="break-all text-xs text-ash">{t('adminUi.id')} <span className="font-mono">{tenant.id}</span></p><Button variant="danger" disabled={SYSTEM_TENANTS.has(tenant.id)} onClick={() => onDelete(tenant)}>{t('adminUi.deleteTenant')}</Button></>}
      </div></details>
      {pluginError && <p role="alert" className="text-sm text-danger">{t('adminUi.fixPluginConfiguration')}</p>}
    </fieldset>}
    {draft.progress && <p role="status" className="mt-4 text-sm text-ash">{t(draft.progress)}</p>}
    {draft.state.uncertain && <Button className="mt-4" variant="secondary" onClick={draft.reload}>{t('adminUi.reloadTenantSettings')}</Button>}
  </Sheet>
}
