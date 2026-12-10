import { Building2, Power, UserRound } from 'lucide-react'
import { Badge } from '../ui'
import { maskBrand } from '../../utils/brand'
import { administratorNames, gatewayName, projectLimit } from './organizations'
import { useTranslation } from '../../localization/useTranslation'

export default function OrganizationCards({ tenants, users, metadata, selectedId, onOpen }) {
  const t = useTranslation()
  return <ul className="flex flex-col gap-3">
    {tenants.map(tenant => {
      const names = administratorNames(users, tenant.id)
      const administrators = names === null ? t('adminUi.organizationAdminsUnavailable') : maskBrand(names) || t('adminUi.administratorUnassigned')
      return <li key={tenant.id}>
      <button type="button" data-tenant-id={tenant.id} title={t('adminUi.tenantSettingsHeading')} aria-current={selectedId === tenant.id ? 'true' : undefined}
        onClick={() => onOpen(tenant)}
        className={`group flex w-full flex-col justify-between gap-3 rounded-lg border p-5 text-left transition-colors hover:bg-mist-soft sm:flex-row ${selectedId === tenant.id ? 'border-ink bg-mist-soft' : 'border-hairline bg-paper'}`}>
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-3">
            <span className="break-words text-base font-medium text-ink">{maskBrand(tenant.name)}</span>
            <Badge tone={tenant.enabled ? 'success' : 'neutral'} className={!tenant.enabled ? 'group-hover:bg-mist group-aria-[current=true]:bg-mist' : ''}><Power aria-hidden="true" />{tenant.enabled ? t('adminUi.organizationEnabled') : t('adminUi.organizationDisabled')}</Badge>
          </span>
          <span className="mt-2 flex items-start gap-2 text-sm text-ash"><UserRound aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span className="break-words">{t('adminUi.administratorLabel')} {administrators}</span></span>
          <span className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ash"><span className="break-all font-mono">{tenant.id}</span><span aria-hidden="true">·</span><span>{gatewayName(t, metadata[tenant.id]?.connections)}</span></span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-xs text-ash"><Building2 aria-hidden="true" className="size-4" />{projectLimit(t, metadata[tenant.id]?.settings)}</span>
      </button>
      </li>
    })}
  </ul>
}
