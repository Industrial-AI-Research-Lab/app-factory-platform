import { Badge } from '../ui'
import { maskBrand } from '../../utils/brand'
import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'

const STATES = {
  idle: ['neutral', 'adminUi.catalogIdle'],
  syncing: ['info', 'adminUi.catalogSyncing'],
  ready: ['success', 'adminUi.catalogReady'],
  error: ['danger', 'adminUi.catalogSyncError'],
}

export default function TenantCatalogStatus({ connection }) {
  const t = useTranslation()
  const { formatDate } = useLocaleFormat()
  if (!connection) return <p className="text-sm text-ash">{t('adminUi.connectionNotConfigured')}</p>
  const [tone, label] = Object.hasOwn(STATES, connection.catalog_status) ? STATES[connection.catalog_status] : ['neutral', 'adminUi.catalogUnknown']
  const updated = formatDate(connection.catalog_updated_at)
  return <div className="space-y-2" aria-label={t('adminUi.catalogStatus')}>
    <p role="status"><Badge tone={tone}>{t(label)}</Badge></p>
    {connection.catalog_error && <p role="alert" className="break-words text-sm text-danger">{maskBrand(connection.catalog_error)}</p>}
    {connection.catalog_stale && <p className="text-sm text-warning">{t('adminUi.refreshStaleCatalog')}</p>}
    <p className="text-xs text-ash">{t('adminUi.lastCatalogSync')} {updated ? <time dateTime={connection.catalog_updated_at}>{updated}</time> : t('adminUi.noCatalogData')}</p>
  </div>
}
