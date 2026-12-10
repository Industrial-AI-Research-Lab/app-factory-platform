import { entityShortDescription } from '../../utils/entity_descriptions'
import { maskBrand } from '../../utils/brand'
import { useTranslation } from '../../localization/useTranslation'

export default function McpDiscoveredToolsPanel({
  discoveredTools,
  selectedDiscovered,
  onToggleAllDiscovered,
  onDiscoveredCheckChange,
  onImport,
  importSaving,
  discovering,
}) {
  const t = useTranslation()
  if (!discovering && (!discoveredTools || discoveredTools.length === 0)) {
    return null
  }

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onImport}
          disabled={importSaving || discovering || !discoveredTools?.length}
          className="px-3 py-1.5 text-xs bg-action text-action-fg hover:bg-action-hover rounded disabled:opacity-50"
        >
          {importSaving ? t('adminUi.importing') : t('adminUi.importSelected')}
        </button>
        {discovering && (
          <span className="text-xs text-ash">{t('adminUi.discoveringTools')}</span>
        )}
      </div>

      {discoveredTools?.length > 0 && (
        <div className="border border-hairline rounded">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-ash border-b border-hairline">
                <th className="px-3 py-2 text-left">
                  <button
                    type="button"
                    onClick={onToggleAllDiscovered}
                    className="underline-offset-2 hover:underline"
                    title={t('adminUi.clickToSelectOrDeselectAll')}
                  >
                    {t('adminUi.use')}
                  </button>
                </th>
                <th className="px-3 py-2 text-left">{t('adminUi.tool')}</th>
                <th className="px-3 py-2 text-left">{t('adminUi.description')}</th>
              </tr>
            </thead>
            <tbody>
              {discoveredTools.map((t, idx) => (
                <tr key={t.name} className="border-b border-hairline">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={!!selectedDiscovered[t.name]}
                      onChange={e => onDiscoveredCheckChange(idx, e.target.checked, e.nativeEvent.shiftKey)}
                      className="accent-ink"
                    />
                  </td>
                  <td className="px-3 py-2 font-mono">{maskBrand(t.name)}</td>
                  <td className="px-3 py-2 text-ash">{maskBrand(entityShortDescription(t)) || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
