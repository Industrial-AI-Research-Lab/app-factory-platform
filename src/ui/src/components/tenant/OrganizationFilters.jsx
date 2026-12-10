import { useId, useState } from 'react'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { Badge, Button, Field, SearchInput, Select } from '../ui'
import { useTranslation } from '../../localization/useTranslation'

export default function OrganizationFilters({ value, onChange }) {
  const t = useTranslation()
  const [open, setOpen] = useState(false)
  const id = useId()
  return <div className="space-y-3">
    <SearchInput aria-label={t('adminUi.searchTenants')} placeholder={t('adminUi.searchByTenant')} value={value.query} onChange={event => onChange({ ...value, query: event.target.value })} />
    <Button variant="secondary" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(current => !current)} className="h-10 w-full justify-start text-ash">
      <SlidersHorizontal aria-hidden="true" />{t('adminUi.tenantFilters')}{value.status && <Badge>1</Badge>}<ChevronDown aria-hidden="true" className={`ml-auto ${open ? 'rotate-180' : ''}`} />
    </Button>
    {open && <div id={id} className="rounded-lg border border-hairline bg-paper p-4">
      <Field label={t('adminUi.organizationStatus')} size="sm"><Select value={value.status} onChange={event => onChange({ ...value, status: event.target.value })}>
        <option value="">{t('adminUi.allTenantsFilter')}</option><option value="enabled">{t('adminUi.organizationEnabled')}</option><option value="disabled">{t('adminUi.organizationDisabled')}</option>
      </Select></Field>
    </div>}
  </div>
}
