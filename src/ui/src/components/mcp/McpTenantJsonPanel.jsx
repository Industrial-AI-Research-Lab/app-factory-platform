import { PRODUCT_NAME, maskBrand } from '../../utils/brand'
import { useTranslation } from '../../localization/useTranslation'

export default function McpTenantJsonPanel({
  embedded = false,
  expanded,
  onToggleExpanded,
  raw,
  onRawChange,
  onSave,
  saving,
  error,
  warnings = [],
  savePreview,
  saveDiff,
}) {
  const t = useTranslation()
  const isOpen = embedded || expanded
  const preview = savePreview?.preview
  const previewError = savePreview?.error

  return (
    <div className="mb-6 bg-paper border border-hairline rounded-lg">
      {embedded ? (
        <div className="px-4 py-3 border-b border-hairline">
          <span className="text-sm font-semibold">{t('adminUi.tenantMcpJsonSavedForThis')} {PRODUCT_NAME} {t('adminUi.mcpTenantJsonPanel.tenant')}</span>
        </div>
      ) : (
        <button
          type="button"
          onClick={onToggleExpanded}
          className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-mist-soft"
        >
          <span className="text-sm font-semibold">{t('adminUi.tenantMcpJsonSavedForThis')} {PRODUCT_NAME} {t('adminUi.mcpTenantJsonPanel.tenant')}</span>
          <span className="text-xs text-ash">{expanded ? t('adminUi.hide') : t('adminUi.show')}</span>
        </button>
      )}
      {isOpen && (
        <div className={`px-4 pb-4 ${embedded ? '' : 'border-t border-hairline'}`}>
          <div className="mt-3 p-3 rounded border border-hairline bg-mist-soft space-y-2">
            <p className="text-xs text-ash">
              {t('adminUi.bulkSync')} <strong className="text-graphite">{t('adminUi.new')}</strong> {t('adminUi.serverBlocksTriggerDiscoverImportOnlyFor')}
            </p>
            {preview && !previewError && (
              <div className="text-xs text-ash bg-canvas border border-hairline rounded px-2 py-2 space-y-1">
                <div className="font-medium text-graphite">{t('adminUi.previewBeforeSave')}</div>
                {preview.added_servers?.length > 0 && (
                  <div>{t('adminUi.importDiscover')} {maskBrand(preview.added_servers.join(', '))}</div>
                )}
                {preview.removed_servers?.length > 0 && (
                  <div className="text-danger">{t('adminUi.removeServers')} {maskBrand(preview.removed_servers.join(', '))}</div>
                )}
                {preview.unchanged_servers?.length > 0 && (
                  <div>{t('adminUi.noRediscovery')} {maskBrand(preview.unchanged_servers.join(', '))}</div>
                )}
                {preview.servers_tool_list_changed?.length > 0 && (
                  <div>{t('adminUi.applyToolsDisabledtools')} {maskBrand(preview.servers_tool_list_changed.join(', '))}</div>
                )}
                {saveDiff?.servers_missing_tools?.length > 0 && (
                  <div>{t('adminUi.importedDbWasEmpty')} {maskBrand(saveDiff.servers_missing_tools.join(', '))}</div>
                )}
                {!preview.added_servers?.length && !preview.removed_servers?.length
                  && !preview.servers_tool_list_changed?.length && (
                  <div>{t('adminUi.noStructuralChangesDetected')}</div>
                )}
              </div>
            )}
            {previewError && (
              <div className="text-xs text-warning bg-warning-soft border border-warning-line rounded px-2 py-1.5">
                {t('adminUi.cannotPreview')} {maskBrand(previewError)}
              </div>
            )}
            <textarea
              value={raw}
              onChange={e => onRawChange(e.target.value)}
              placeholder='{ "mcpServers": { "docling-adapter-mcp": { "url": "https://..." } } }'
              rows={15}
              className="code-input w-full rounded border px-2 py-1.5 font-mono text-xs"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onSave}
                disabled={saving || !!previewError}
                className="px-3 py-1.5 text-xs bg-action text-action-fg hover:bg-action-hover rounded disabled:opacity-50"
              >
                {saving ? t('adminUi.saving') : t('adminUi.saveTenantJson')}
              </button>
            </div>
            {warnings.length > 0 && (
              <ul className="text-xs text-warning bg-warning-soft border border-warning-line rounded px-2 py-1.5 list-disc pl-4 space-y-0.5">
                {warnings.map((w, i) => (
                  <li key={i}>{maskBrand(w)}</li>
                ))}
              </ul>
            )}
            {error && (
              <div className="text-xs text-danger bg-danger-soft border border-danger-line rounded px-2 py-1.5">{maskBrand(error)}</div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
