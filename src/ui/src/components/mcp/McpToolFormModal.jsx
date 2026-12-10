import { Save, X } from 'lucide-react'
import { SHORT_DESCRIPTION_MAX_LEN } from '../../utils/entity_descriptions'
import { maskBrand } from '../../utils/brand'
import { useTranslation } from '../../localization/useTranslation'
import { adminApiDetail } from '../../localization/adminEntityCopy'

export default function McpToolFormModal({
  open,
  editingId,
  form,
  setForm,
  modalError,
  formIdHasSpaces,
  saving,
  onClose,
  onSave,
  onClearModalError,
}) {
  const t = useTranslation()
  if (!open) return null

  return (
    <div className="fixed inset-0 bg-scrim/20 flex items-center justify-center z-50 p-2 overflow-y-auto">
      <div className="bg-paper border border-hairline rounded-lg w-full max-w-2xl p-6 my-4">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">{editingId ? t('adminUi.editMcpTool') : t('adminUi.newMcpTool')}</h2>
          <button type="button" onClick={onClose}><X className="w-5 h-5 text-ash hover:text-ink" /></button>
        </div>
        <div className="space-y-3">
          <label className="block">
            <span className="text-xs text-ash">{t('adminUi.identifier')}</span>
            <input
              type="text"
              value={form.id}
              disabled={!!editingId}
              onChange={e => setForm(f => ({ ...f, id: e.target.value }))}
              className={`w-full bg-paper border rounded px-2 py-1.5 text-sm mt-1 disabled:opacity-50 ${
                formIdHasSpaces ? 'border-danger' : 'border-control-line'
              }`}
            />
            {formIdHasSpaces && (
              <p className="mt-1 text-xs text-danger">{t('adminUi.toolIdCannotContainSpacesUseOr')}</p>
            )}
          </label>
          <label className="block">
            <span className="text-xs text-ash">{t('adminUi.wireName')}</span>
            <input
              type="text"
              value={form.name}
              onChange={e => {
                setForm(f => ({ ...f, name: e.target.value }))
                if (onClearModalError) onClearModalError()
              }}
              className={`w-full bg-paper border rounded px-2 py-1.5 text-sm mt-1 font-mono ${
                modalError?.code === 'name_conflict' ? 'border-warning' : 'border-control-line'
              }`}
            />
            <p className="mt-1 text-xs text-ash">
              {t('adminUi.pathAIdentityLlmFunctionNameAnd')}
            </p>
          </label>
          <label className="block">
            <span className="text-xs text-ash">{t('adminUi.mcpRpcName')}</span>
            <input
              type="text"
              value={form.rpc_name}
              onChange={e => {
                setForm(f => ({ ...f, rpc_name: e.target.value }))
                if (onClearModalError) onClearModalError()
              }}
              className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm mt-1"
            />
            <p className="mt-1 text-xs text-ash">{t('adminUi.rpcContractForToolsCallUpTo')}</p>
          </label>
          {modalError && (
            <div className="bg-danger-soft border border-danger-line text-danger rounded px-3 py-2 text-xs space-y-1.5">
              <p>{adminApiDetail(t, modalError)}</p>
              {modalError.code === 'name_conflict' && modalError.suggested_name && (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-ash">{t('adminUi.suggestedName')}</span>
                  <code className="bg-mist px-1.5 py-0.5 rounded font-mono">{maskBrand(modalError.suggested_name)}</code>
                  <button
                    type="button"
                    onClick={() => {
                      setForm(f => ({ ...f, name: modalError.suggested_name }))
                      if (onClearModalError) onClearModalError()
                    }}
                    className="px-2 py-0.5 bg-action hover:bg-action-hover text-action-fg rounded text-xs"
                  >
                    {t('adminUi.useThisName')}
                  </button>
                </div>
              )}
            </div>
          )}
          <label className="block">
            <span className="text-xs text-ash">{t('adminUi.shortDescription')}</span>
            <input
              type="text"
              maxLength={SHORT_DESCRIPTION_MAX_LEN}
              value={form.short_description}
              onChange={e => setForm(f => ({ ...f, short_description: e.target.value }))}
              className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm mt-1"
            />
          </label>
          <label className="block">
            <span className="text-xs text-ash">{t('adminUi.longDescription')}</span>
            <textarea
              value={form.long_description}
              onChange={e => setForm(f => ({ ...f, long_description: e.target.value }))}
              placeholder={t('adminUi.optionalDetailsForLlmToolSchema')}
              rows={3}
              className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm mt-1"
            />
          </label>
          <label className="block">
            <span className="text-xs text-ash">{t('adminUi.mcpServerIdServerIdentifierInConfig')}</span>
            <input
              type="text"
              value={form.mcp_server}
              onChange={e => setForm(f => ({ ...f, mcp_server: e.target.value }))}
              placeholder="my_mcp_server"
              className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm mt-1"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded border border-hairline bg-canvas">
            <label className="block">
              <span className="text-xs text-ash">{t('adminUi.containerScopeLocalDockerHttp')}</span>
              <select
                value={form.mcp_runtime_scope}
                onChange={e => setForm(f => ({ ...f, mcp_runtime_scope: e.target.value }))}
                className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm mt-1"
              >
                <option value="project">{t('adminUi.projectRemoveWhenProjectCompletes')}</option>
                <option value="tenant">{t('adminUi.tenantSharedPerTenantIdleStopsContainer')}</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-ash">{t('adminUi.idleTimeoutSecEmptyDefault1No')}</span>
              <input
                type="text"
                inputMode="numeric"
                value={form.mcp_idle_timeout}
                onChange={e => setForm(f => ({ ...f, mcp_idle_timeout: e.target.value }))}
                placeholder="600"
                className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm mt-1"
              />
            </label>
            <label className="block">
              <span className="text-xs text-ash">{t('adminUi.onProjectCompleteDocker')}</span>
              <select
                value={form.mcp_on_project_complete}
                onChange={e => setForm(f => ({ ...f, mcp_on_project_complete: e.target.value }))}
                className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm mt-1"
              >
                <option value="remove">{t('adminUi.stopAndRemove')}</option>
                <option value="stop_only">{t('adminUi.stopOnlyNoDockerRmFor1')}</option>
              </select>
            </label>
          </div>
          <p className="text-xs text-ash -mt-1">
            {t('adminUi.tenantContainerIsFullyRemovedOnlyWhen')} <code className="text-ash">--rm</code>{t('adminUi.stopBehaviorFollowsTheOptionsAbove')}
          </p>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={e => setForm(f => ({ ...f, enabled: e.target.checked }))}
              className="accent-ink"
            />
            <span className="text-sm">{t('adminUi.enabled')}</span>
          </label>
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs bg-paper border border-hairline hover:bg-mist-soft rounded">{t('adminUi.cancel')}</button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving || formIdHasSpaces}
            className="px-4 py-2 text-xs bg-action text-action-fg hover:bg-action-hover rounded flex items-center gap-1 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? t('adminUi.saving') : editingId ? t('adminUi.update') : t('adminUi.create')}
          </button>
        </div>
      </div>
    </div>
  )
}
