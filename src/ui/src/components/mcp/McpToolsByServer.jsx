import { useState } from 'react'
import { Activity, ChevronDown, ChevronRight, RotateCcw, Settings, ToggleLeft, ToggleRight } from 'lucide-react'
import { aggregateServerHealthRow } from './healthMerge'
import { maskBrand } from '../../utils/brand'
import { healthStatusColor, healthStatusLabel, mcpCategoryLabel } from './helpers'
import { isHttpConnectionSettingsGroup } from './mcpServerGroups'
import { useTranslation } from '../../localization/useTranslation'

export default function McpToolsByServer({
  groups,
  loading,
  saving,
  healthResult,
  healthLoading,
  onHealthCheckServer,
  onToggleEnabled,
  onEdit,
  onDelete,
  onRestartServer,
  onDeleteServer,
  onServerSettings,
  isRoot = false,
  selectedServerIds,
  onToggleServerSelected,
}) {
  const t = useTranslation()
  const [collapsed, setCollapsed] = useState({})

  const toggleGroup = (serverId) => {
    setCollapsed(prev => ({ ...prev, [serverId]: !prev[serverId] }))
  }

  if (!loading && groups.length === 0) {
    return (
      <div className="bg-paper border border-hairline rounded-lg px-4 py-8 text-center text-ash text-sm">
        {t('adminUi.noMcpToolsFound')}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {groups.map((group) => {
        const { groupKey, tenantId, serverId, tools, isRestartableZip } = group
        const isCollapsed = collapsed[groupKey] === true
        const hrow = aggregateServerHealthRow(healthResult, serverId)
        const hStatus = hrow?.status
        const serverDeleting = Boolean(saving[`server:${groupKey}`])
        const canDeleteServer = serverId !== '(no server)' && tools.length > 0 && onDeleteServer
        const canSelect = serverId !== '(no server)' && typeof onToggleServerSelected === 'function'
        const canPulse = serverId !== '(no server)' && typeof onHealthCheckServer === 'function'
        return (
          <div key={groupKey} className="bg-paper border border-hairline rounded-lg overflow-hidden">
            <div className="flex items-center border-b border-hairline">
              {canSelect && (
                <label className="shrink-0 pl-3 flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedServerIds?.[groupKey])}
                    onChange={() => onToggleServerSelected(groupKey)}
                    className="rounded border-hairline bg-paper"
                    aria-label={t('adminUi.selectServer', { value1: maskBrand(serverId) })}
                  />
                </label>
              )}
              <button
                type="button"
                onClick={() => toggleGroup(groupKey)}
                className="flex-1 flex items-center gap-2 px-4 py-2.5 text-left hover:bg-mist-soft min-w-0"
              >
                {isCollapsed
                  ? <ChevronRight className="w-4 h-4 text-ash shrink-0" />
                  : <ChevronDown className="w-4 h-4 text-ash shrink-0" />}
                <span className="font-mono text-sm text-ink truncate">{maskBrand(serverId)}</span>
                <span className="text-xs text-ash shrink-0">{tenantId}</span>
                <span className="text-xs text-ash shrink-0">({tools.length})</span>
                <span className={`text-xs ml-2 truncate ${hStatus ? healthStatusColor(hStatus) : 'text-ash'}`}>
                  {hStatus ? healthStatusLabel(hStatus, t) : t('adminUi.notChecked')}
                  {hrow?.tools_count != null && hrow.tools_count !== tools.length && (
                    <span className="text-ash font-normal">
                      {' '}· {hrow.tools_count} {t('adminUi.onServer')}
                    </span>
                  )}
                </span>
              </button>
              {canPulse && (
                <button
                  type="button"
                  onClick={() => onHealthCheckServer(group)}
                  disabled={healthLoading}
                  className="shrink-0 mr-2 p-1.5 text-violet hover:bg-violet-soft rounded disabled:opacity-50"
                  title={t('adminUi.mcpToolsByServer.healthCheck', { value1: maskBrand(serverId) })}
                >
                  <Activity className={`w-3.5 h-3.5 ${healthLoading ? 'animate-pulse' : ''}`} />
                </button>
              )}
              {serverId !== '(no server)'
                && typeof onServerSettings === 'function'
                && (isRoot || tenantId !== '__system__')
                && isHttpConnectionSettingsGroup(group) && (
                <button
                  type="button"
                  onClick={() => onServerSettings(group)}
                  disabled={serverDeleting}
                  className="shrink-0 mr-2 p-1.5 text-graphite hover:text-ink hover:bg-mist-soft rounded disabled:opacity-50"
                  title={t('adminUi.serverSettingsNamed', { value1: maskBrand(serverId) })}
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
              )}
              {isRestartableZip && typeof onRestartServer === 'function' && (
                <button
                  type="button"
                  onClick={() => onRestartServer(group)}
                  disabled={serverDeleting}
                  className="shrink-0 mr-2 p-1.5 text-ink hover:text-ink hover:bg-mist-soft rounded disabled:opacity-50"
                  title={t('adminUi.restartZipMcp', { value1: maskBrand(serverId) })}
                >
                  <RotateCcw className={serverDeleting ? 'w-3.5 h-3.5 animate-spin' : 'w-3.5 h-3.5'} />
                </button>
              )}
              {canDeleteServer && (
                <button
                  type="button"
                  onClick={() => onDeleteServer(group)}
                  disabled={serverDeleting}
                  className="shrink-0 mr-3 px-2.5 py-1 text-xs text-danger hover:text-danger/80 border border-danger-line rounded hover:bg-danger-soft disabled:opacity-50"
                  title={t('adminUi.deleteServerAndAllTools', { value1: maskBrand(serverId) })}
                >
                  {serverDeleting ? t('adminUi.mcpToolsByServer.deleting') : t('adminUi.deleteServer')}
                </button>
              )}
            </div>
            {!isCollapsed && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-sm">
                  <thead>
                    <tr className="text-xs text-ash border-b border-hairline">
                      <th className="text-left px-4 py-2">{t('adminUi.identifier')}</th>
                      <th className="text-left px-4 py-2">{t('adminUi.a2AConfigurations.name')}</th>
                      <th className="text-left px-4 py-2">{t('adminUi.category')}</th>
                      <th className="text-center px-4 py-2">{t('adminUi.enabled')}</th>
                      <th className="text-right px-4 py-2">{t('adminUi.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tools.map(tool => {
                      const id = tool.id || tool._id
                      return (
                        <tr key={id} className="border-b border-hairline hover:bg-mist-soft">
                          <td className="px-4 py-2 font-mono text-xs">{id}</td>
                          <td className="px-4 py-2">{maskBrand(tool.name)}</td>
                          <td className="px-4 py-2">
                            <span className="text-xs bg-mist px-2 py-0.5 rounded">{mcpCategoryLabel(tool.category)}</span>
                          </td>
                          <td className="px-4 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => onToggleEnabled(tool)}
                              disabled={saving[id]}
                              className="inline-flex items-center"
                            >
                              {tool.enabled
                                ? <ToggleRight className="w-5 h-5 text-success" />
                                : <ToggleLeft className="w-5 h-5 text-ash" />}
                            </button>
                          </td>
                          <td className="px-4 py-2 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-2 min-w-[110px]">
                              <button type="button" onClick={() => onEdit(tool)} className="px-2 py-1 text-xs text-graphite hover:text-ink">{t('adminUi.edit')}</button>
                              <button type="button" onClick={() => onDelete(tool)} className="px-2 py-1 text-xs text-danger hover:text-danger/80">{t('adminUi.delete')}</button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
