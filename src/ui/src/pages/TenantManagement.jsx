import { useMemo, useState } from 'react'
import { Building2, Plus, RefreshCw } from 'lucide-react'
import { Button, EmptyState, LoadingState, PageHeader } from '../components/ui'
import ConfirmDialog from '../components/ConfirmDialog'
import OrganizationSheet from '../components/tenant/OrganizationSheet'
import OrganizationCards from '../components/tenant/OrganizationCards'
import OrganizationFilters from '../components/tenant/OrganizationFilters'
import { filterOrganizations } from '../components/tenant/organizations'
import { useOrganizations } from '../hooks/useOrganizations'
import { maskBrand } from '../utils/brand'
import { SYSTEM_TENANTS } from './tenantManagementUtils'
import { useTranslation } from '../localization/useTranslation'
import { adminApiDetail } from '../localization/adminEntityCopy'

export default function TenantManagement() {
  const t = useTranslation()
  const data = useOrganizations()
  const [view, setView] = useState({ query: '', status: '' })
  const [selectedId, setSelectedId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)
  const selected = data.tenants.find(tenant => tenant.id === selectedId)
  const shown = useMemo(() => filterOrganizations(data.tenants, view, data.users), [data.tenants, view, data.users])
  const created = tenant => {
    setCreating(false)
    setSelectedId(tenant.id)
  }
  const remove = async () => {
    if (!deleteTarget || deleting || SYSTEM_TENANTS.has(deleteTarget.id)) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await data.remove(deleteTarget.id)
      setDeleteTarget(null)
      setSelectedId(null)
    } catch (error) { setDeleteError(error) }
    finally { setDeleting(false) }
  }
  return <div className="min-h-full bg-canvas text-ink">
    <PageHeader title={t('adminUi.tenantManagement.tenant')} description={t('adminUi.manageTenants')} className="bg-paper"
      toolbar={<><Button onClick={() => setCreating(true)}><Plus aria-hidden="true" />{t('adminUi.createTenant')}</Button><Button variant="secondary" onClick={data.load} disabled={data.loading}><RefreshCw aria-hidden="true" className={data.loading ? 'animate-spin motion-reduce:animate-none' : ''} />{t('adminUi.refreshTenants')}</Button></>} />
    <main className="space-y-6 px-4 py-6 sm:px-8">
      <OrganizationFilters value={view} onChange={setView} />
      {data.error && <div role="alert" className="space-y-3 rounded-lg border border-danger-line bg-danger-soft p-5 text-sm text-danger"><p>{t('adminUi.failedToLoadTenants')} {adminApiDetail(t, data.error)}</p><Button variant="secondary" onClick={data.load} disabled={data.loading}>{t('adminUi.retryTenants')}</Button></div>}
      {data.loading ? <LoadingState label={t('adminUi.loadingTenants')} /> : <>
        <OrganizationCards tenants={shown} users={data.users} metadata={data.metadata} selectedId={selectedId} onOpen={tenant => setSelectedId(tenant.id)} />
        {!shown.length && !data.error && <EmptyState icon={Building2} title={data.tenants.length ? t('adminUi.noMatchingTenants') : t('adminUi.noTenantsYet')}
          description={data.tenants.length ? t('adminUi.tryAnotherTenantSearch') : t('adminUi.createTenantForGateway')}
          action={data.tenants.length ? <Button variant="secondary" onClick={() => setView({ query: '', status: '' })}>{t('adminUi.clearTenantFilters')}</Button> : <Button onClick={() => setCreating(true)}>{t('adminUi.createTenant')}</Button>} />}
      </>}
    </main>
    {creating && <OrganizationSheet api={data} onClose={() => setCreating(false)} onSaved={created} />}
    {selected && !creating && <OrganizationSheet key={selected.id} tenant={selected} api={data} onClose={() => setSelectedId(null)} onSaved={() => setSelectedId(null)}
      onDelete={tenant => { setDeleteError(null); setDeleteTarget(tenant) }} />}
    <ConfirmDialog open={!!deleteTarget} title={t('adminUi.deleteTenantQuestion')} message={t('adminUi.deleteTenantWarning', { value1: maskBrand(deleteTarget?.name || '') })}
      confirmLabel={deleting ? t('adminUi.deletingTenant') : t('adminUi.deleteTenant')} cancelLabel={t('adminUi.cancelTenantAction')} onConfirm={remove} onClose={() => !deleting && setDeleteTarget(null)}>
      {deleteError && <p role="alert" className="text-sm text-danger">{adminApiDetail(t, deleteError)}</p>}
    </ConfirmDialog>
  </div>
}
