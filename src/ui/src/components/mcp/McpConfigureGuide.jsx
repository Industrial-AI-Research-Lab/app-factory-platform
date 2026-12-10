import { FileJson, Search } from 'lucide-react'
import { PRODUCT_NAME } from '../../utils/brand'
import { useTranslation } from '../../localization/useTranslation'

export default function McpConfigureGuide() {
  const t = useTranslation()
  return (
    <div className="grid gap-3 md:grid-cols-2 mb-5">
      <div className="rounded-lg border border-hairline bg-paper p-4">
        <div className="flex items-center gap-2 mb-2">
          <Search className="w-4 h-4 text-info shrink-0" />
          <h3 className="text-sm font-semibold text-ink">{t('adminUi.serverDiscoveryStepByStep')}</h3>
        </div>
        <p className="text-xs text-ash leading-relaxed">
          {t('adminUi.for')} <strong className="text-graphite">{t('adminUi.oneNewMcpServer')}</strong>{t('adminUi.enterConnectionSettingsRun')}
          {' '}<strong className="text-graphite">{t('adminUi.discoverTools')}</strong>{t('adminUi.selectToolsThen')}{' '}
          <strong className="text-graphite">{t('adminUi.importSelected')}</strong>. {PRODUCT_NAME} {t('adminUi.savesToolsInTheDatabaseAndUpdates')} <strong className="text-graphite">{t('adminUi.fillTheForm')}</strong>
          {' '}{t('adminUi.pasteFromYourLocalCursorFileIt')}
        </p>
      </div>
      <div className="rounded-lg border border-hairline bg-paper p-4">
        <div className="flex items-center gap-2 mb-2">
          <FileJson className="w-4 h-4 text-warning shrink-0" />
          <h3 className="text-sm font-semibold text-ink">{t('adminUi.tenantMcpJsonBulkSync')}</h3>
        </div>
        <p className="text-xs text-ash leading-relaxed">
          {t('adminUi.theEditorBelowIsThe')} <strong className="text-graphite">{t('adminUi.savedTenantConfiguration')}</strong> {t('adminUi.likeCursorSMcpJson')} <strong className="text-graphite">{t('adminUi.saveTenantJson')}</strong> {t('adminUi.syncsMongoNewServersAreDiscoveredAnd')}{' '}
          <code className="text-graphite">tools</code> / <code className="text-graphite">disabledTools</code> {t('adminUi.whenYouMeanToEnableOrDisable')}
        </p>
      </div>
    </div>
  )
}
