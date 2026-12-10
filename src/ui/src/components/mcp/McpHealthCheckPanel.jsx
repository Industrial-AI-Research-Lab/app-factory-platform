import { Fragment } from 'react'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { healthStatusColor, healthStatusLabel } from './helpers'
import { maskBrand } from '../../utils/brand'
import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'

export default function McpHealthCheckPanel({
  dismissed,
  loading,
  error,
  result,
  collapsed,
  onToggleCollapsed,
  onDismiss,
}) {
  const t = useTranslation()
  const { formatDate, formatNumber } = useLocaleFormat()
  if (dismissed || loading || (!error && !result)) return null

  return (
    <div className={`rounded-lg mb-4 overflow-hidden border ${
      error ? 'bg-danger-soft border-danger-line' : 'bg-paper border-hairline'
    }`}>
      <div className={`px-4 py-2 text-xs flex items-start gap-2 border-b ${
        error ? 'border-danger-line text-danger' : 'border-hairline text-ash'
      }`}>
        <button
          type="button"
          onClick={onToggleCollapsed}
          className="flex flex-wrap gap-3 flex-1 min-w-0 text-left hover:opacity-90"
          title={collapsed ? t('adminUi.expand') : t('adminUi.collapse')}
        >
          <span className="font-medium text-ink">{t('adminUi.mcpHealthCheck')}</span>
          {result?.checked_at && (
            <span>
              {t('adminUi.checked')}{' '}
              <span className={error ? 'text-danger' : 'text-ink'}>
                {formatDate(result.checked_at, { dateStyle: 'medium', timeStyle: 'long' }) || '—'}
              </span>
            </span>
          )}
          {result && !error && (
            <>
              <span className="text-success">{t('adminUi.healthOk')} {formatNumber(result.summary_ok ?? 0)}</span>
              <span className="text-danger">{t('adminUi.healthError')} {formatNumber(result.summary_error ?? 0)}</span>
              <span className="text-warning">{t('adminUi.healthSkipped')} {formatNumber(result.summary_skipped ?? 0)}</span>
              <span className="text-warning">{t('adminUi.allowlist')} {formatNumber(result.summary_policy_blocked ?? 0)}</span>
              <span className="text-ash">{t('adminUi.notFound')} {formatNumber(result.summary_not_found ?? 0)}</span>
            </>
          )}
          {error && (
            <span className="text-danger truncate max-w-full">{t('adminUi.failed')} {maskBrand(error)}</span>
          )}
        </button>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onToggleCollapsed}
            className="p-1 rounded text-ash hover:text-ink hover:bg-mist-soft"
            title={collapsed ? t('adminUi.expand') : t('adminUi.collapse')}
          >
            {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="p-1 rounded text-ash hover:text-ink hover:bg-mist-soft"
            title={t('adminUi.close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
      {!collapsed && (
        <div className="overflow-x-auto">
          {error && <p className="px-4 py-3 text-sm text-danger">{maskBrand(error)}</p>}
          {result?.servers?.length > 0 && (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-ash border-b border-hairline text-left">
                  <th className="px-4 py-2">{t('adminUi.mcpDiscoveryPanel.server')}</th>
                  <th className="px-4 py-2">{t('adminUi.status')}</th>
                  <th className="px-4 py-2">{t('adminUi.hostMode')}</th>
                  <th className="px-4 py-2">{t('adminUi.tools')}</th>
                  <th className="px-4 py-2">{t('adminUi.ms')}</th>
                  <th className="px-4 py-2">{t('adminUi.mcpHealthCheckPanel.message')}</th>
                </tr>
              </thead>
              <tbody>
                {result.servers.map((row, i) => {
                  const st = row.status
                  const missing = Array.isArray(row.missing_tools) ? row.missing_tools : []
                  return (
                    <Fragment key={`${row.server_id}-${i}`}>
                      <tr className={missing.length ? '' : 'border-b border-hairline'}>
                        <td className="px-4 py-2 font-mono text-ink">{maskBrand(row.server_id)}</td>
                        <td className={`px-4 py-2 ${healthStatusColor(st)}`}>{healthStatusLabel(st, t)}</td>
                        <td className="px-4 py-2 text-ash max-w-[200px] truncate" title={`${row.mode} ${maskBrand(row.endpoint_host) || ''}`}>
                          {row.mode} · {maskBrand(row.endpoint_host) || '—'}
                        </td>
                        <td className="px-4 py-2 text-graphite">{formatNumber(row.tools_count) || '—'}</td>
                        <td className="px-4 py-2 text-ash">{formatNumber(row.duration_ms) || '—'}</td>
                        <td className="px-4 py-2 text-ash max-w-lg whitespace-pre-wrap break-words">{maskBrand(row.message) || '—'}</td>
                      </tr>
                      {missing.length > 0 && (
                        <tr className="border-b border-hairline">
                          <td colSpan={6} className="px-4 pb-2 text-ash">
                            {t('adminUi.mcpHealthCheckPanel.missingTools', { count: missing.length })}{' '}
                            <span className="font-mono text-graphite break-all">{missing.map(maskBrand).join(', ')}</span>
                            <span className="block">{t('adminUi.mcpHealthCheckPanel.missingToolsHint')}</span>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          )}
          {result && (!result.servers || result.servers.length === 0) && !error && (
            <p className="px-4 py-3 text-sm text-ash">
              {t('adminUi.noMcpServersFoundInSavedTools')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
