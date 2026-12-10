import { useTranslation } from '../../localization/useTranslation'
import { maskBrand } from '../../utils/brand'
import { ROOT_TENANT_ID, SYSTEM_TENANT_ID } from '../../utils/workflowTenantScope'

export default function TenantBadge({ tenantId }) {
  const t = useTranslation()
  const tone = tenantId === SYSTEM_TENANT_ID
    ? 'border-warning-line bg-warning-soft text-warning'
    : 'border-hairline bg-mist-soft text-graphite'
  return (
    <span data-tenant-badge="true" className={`inline-flex items-center h-[18px] px-1.5 rounded border text-xs font-medium leading-none shrink-0 ${tone}`}>
      {tenantId === SYSTEM_TENANT_ID ? t('workflowUi.tenant.system') : tenantId === ROOT_TENANT_ID ? t('workflowUi.tenant.root') : maskBrand(tenantId) || t('workflowUi.tenant.none')}
    </span>
  )
}
