import { useId, useState } from 'react'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { Badge, Button, Field, SearchInput, Select } from '../ui'
import { ROLES, roleLabel, tenantLabels } from './users'
import { useTranslation } from '../../localization/useTranslation'

export const DEFAULT_VIEW = { query: '', role: '', status: '', tenant: '', sort: { field: 'name', order: 'asc' } }

export default function UserFilters({ value, onChange, tenants }) {
  const t = useTranslation()
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const sortId = useId()
  const inUse = [value.role, value.status, value.tenant].filter(Boolean).length
  const set = (changes) => onChange({ ...value, ...changes })
  const labels = tenantLabels(tenants ?? [])

  return (
    <div className="flex flex-col gap-3">
      <SearchInput
        aria-label={t('adminUi.searchUsers')}
        placeholder={t('adminUi.searchByNameEmailOrId')}
        value={value.query}
        onChange={(event) => set({ query: event.target.value })}
      />
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((current) => !current)}
        className="group flex h-12 w-full items-center gap-2 rounded-lg border border-hairline bg-paper px-4 text-sm font-medium text-ink transition-colors hover:bg-mist-soft"
      >
        <SlidersHorizontal aria-hidden="true" className="size-4 text-graphite" />
        {t('adminUi.filters')}
        {inUse > 0 && <Badge className="group-hover:bg-mist">{inUse}</Badge>}
        <ChevronDown aria-hidden="true" className={`ml-auto size-4 text-ash transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div id={panelId} className="rounded-lg border border-hairline bg-paper px-5">
          <div className="divide-y divide-hairline">
            <div className="grid gap-4 py-5 sm:grid-cols-2">
              <Field label={t('adminUi.status')}>
                <Select value={value.status} onChange={(event) => set({ status: event.target.value })}>
                  <option value="">{t('adminUi.anyStatus')}</option>
                  <option value="active">{t('adminUi.newUserSheet.active')}</option>
                  <option value="inactive">{t('adminUi.inactive')}</option>
                </Select>
              </Field>
              <Field label={t('adminUi.role')}>
                <Select value={value.role} onChange={(event) => set({ role: event.target.value })}>
                  <option value="">{t('adminUi.allRoles')}</option>
                  {[...ROLES].reverse().map((role) => (
                    <option key={role} value={role}>
                      {roleLabel(role, t)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div role="group" aria-labelledby={sortId} className="flex flex-col gap-3 py-5">
              <p id={sortId} className="text-sm font-medium text-ink">
                {t('adminUi.sort')}
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t('adminUi.field')} size="sm">
                  <Select value={value.sort.field} onChange={(event) => set({ sort: { ...value.sort, field: event.target.value } })}>
                    <option value="name">{t('adminUi.a2AConfigurations.name')}</option>
                    <option value="created_at">{t('adminUi.dateAdded')}</option>
                    <option value="last_login">{t('adminUi.lastSignIn')}</option>
                  </Select>
                </Field>
                <Field label={t('adminUi.direction')} size="sm">
                  <Select value={value.sort.order} onChange={(event) => set({ sort: { ...value.sort, order: event.target.value } })}>
                    <option value="asc">{t('adminUi.ascending')}</option>
                    <option value="desc">{t('adminUi.descending')}</option>
                  </Select>
                </Field>
              </div>
            </div>
            {tenants && (
              <div className="py-5">
                <Field label={t('adminUi.tenantManagement.tenant')}>
                  <Select value={value.tenant} onChange={(event) => set({ tenant: event.target.value })}>
                    <option value="">{t('adminUi.allTenants')}</option>
                    {tenants.map((tenant) => (
                      <option key={tenant.id} value={tenant.id}>
                        {labels[tenant.id]}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            )}
          </div>
          {inUse > 0 && (
            <div className="pb-4">
              <Button variant="ghost" size="sm" className="-ml-3" onClick={() => set({ role: '', status: '', tenant: '' })}>
                {t('adminUi.clearFilters')}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
