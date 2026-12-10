import { DEFAULT_MCP_NPX_DOCKER_IMAGE } from '../../utils/mcp_cursor_preset'
import { entityShortDescription } from '../../utils/entity_descriptions'
import { maskBrand } from '../../utils/brand'
import HeadersEditor from './HeadersEditor'
import { useTranslation } from '../../localization/useTranslation'

export default function McpDiscoveryPanel({
  embedded = false,
  expanded,
  onToggleExpanded,
  discoverForm,
  setDiscoverForm,
  discoveryConnectMode,
  setDiscoveryConnectMode,
  discoverServerIdHasSpaces,
  mcpParseRaw,
  setMcpParseRaw,
  mcpPresetNpxDockerImage,
  setMcpPresetNpxDockerImage,
  mcpPresetError,
  setMcpPresetError,
  mcpPresetWarnings,
  mcpPresetEntries,
  mcpPresetSelectedKey,
  onParseCursorPresetJson,
  onMcpPresetServerChange,
  discovering,
  onDiscover,
  onImport,
  importSaving,
  discoveredTools,
  selectedDiscovered,
  onToggleAllDiscovered,
  onDiscoveredCheckChange,
}) {
  const t = useTranslation()
  const isOpen = embedded || expanded

  return (
    <div className="mb-6 bg-paper border border-hairline rounded-lg">
      {embedded ? (
        <div className="px-4 py-3 border-b border-hairline">
          <span className="text-sm font-semibold">{t('adminUi.externalMcpServerDiscovery')}</span>
        </div>
      ) : (
        <button
          type="button"
          onClick={onToggleExpanded}
          className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-mist-soft"
        >
          <span className="text-sm font-semibold">{t('adminUi.externalMcpServerDiscovery')}</span>
          <span className="text-xs text-ash">{expanded ? t('adminUi.hide') : t('adminUi.show')}</span>
        </button>
      )}

      {isOpen && (
        <div className={`px-4 pb-4 ${embedded ? '' : 'border-t border-hairline'}`}>
          <div className="mt-3 p-3 rounded border border-hairline bg-mist-soft space-y-2">
            <div className="text-xs text-ash font-medium">{t('adminUi.pasteFromLocalCursorFileFillsForm')}</div>
            <p className="text-xs text-ash">
              {t('adminUi.thisBoxDoes')} <strong className="text-graphite">{t('adminUi.not')}</strong> {t('adminUi.saveTenantMcpJsonItOnlyFills')} <code className="text-ash">mcpServers</code> {t('adminUi.keyFields')}{' '}
              <code className="text-ash">url</code>,{' '}
              <code className="text-ash">image</code>+<code className="text-ash">args</code>,{' '}
              <code className="text-ash">env</code>,{' '}
              <code className="text-ash">headers</code>,{' '}
              <code className="text-ash">timeout</code> {t('adminUi.msAreMappedIntoTheFormBelow')} <code className="text-ash">transport</code>:{' '}
              <code className="text-ash">http</code> {t('adminUi.or')}{' '}
              <code className="text-ash">streamable-http</code> {t('adminUi.mcpDiscoveryPanel.forUrls')}
            </p>
            <p className="text-xs text-ash">
              {t('adminUi.mcpDiscoveryPanel.commandGuidance')}
            </p>
            <div className="flex flex-col gap-2 text-xs text-ash border border-hairline rounded px-2 py-2 bg-canvas">
              <label className="flex flex-col gap-1">
                <span className="text-ash">{t('adminUi.dockerImageTagForNpxRunner')}</span>
                <input
                  type="text"
                  value={mcpPresetNpxDockerImage}
                  onChange={e => setMcpPresetNpxDockerImage(e.target.value)}
                  placeholder={DEFAULT_MCP_NPX_DOCKER_IMAGE}
                  className="bg-paper border border-hairline rounded px-2 py-1 text-ink font-mono"
                />
              </label>
            </div>
            <div className="text-xs text-ash font-medium mt-1">{t('adminUi.jsonToParseAndFillTheForm')}</div>
            <textarea
              value={mcpParseRaw}
              onChange={e => { setMcpParseRaw(e.target.value); setMcpPresetError(null) }}
              placeholder={t('adminUi.fullMcpJsonMcpserversBlockOrIndividual')}
              rows={15}
              className="code-input w-full rounded border px-2 py-1.5 font-mono text-xs"
            />
            {mcpPresetError && (
              <div className="text-xs text-danger bg-danger-soft border border-danger-line rounded px-2 py-1.5">{maskBrand(mcpPresetError)}</div>
            )}
            {mcpPresetWarnings.length > 0 && (
              <ul className="text-xs text-warning list-disc pl-4 space-y-0.5">
                {mcpPresetWarnings.map((w, i) => <li key={i}>{maskBrand(w)}</li>)}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <button
                type="button"
                onClick={onParseCursorPresetJson}
                className="px-3 py-1.5 text-xs bg-paper border border-hairline hover:bg-mist rounded"
              >
                {t('adminUi.parseAndFillForm')}
              </button>
              {mcpPresetEntries && mcpPresetEntries.length > 1 && (
                <label className="flex items-center gap-2 text-xs text-ash">
                  <span>{t('adminUi.mcpDiscoveryPanel.server')}</span>
                  <select
                    value={mcpPresetSelectedKey}
                    onChange={e => onMcpPresetServerChange(e.target.value)}
                    className="bg-paper border border-hairline rounded px-2 py-1 text-ink"
                  >
                    {mcpPresetEntries.map(([k]) => (
                      <option key={k} value={k}>{k}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setDiscoveryConnectMode('remote')}
              className={`px-3 py-1.5 text-xs rounded border transition-colors ${
                discoveryConnectMode === 'remote'
                  ? 'bg-ink border-ink text-ink-fg'
                  : 'bg-paper border-control-line text-graphite hover:bg-mist-soft'
              }`}
            >
              {t('adminUi.remoteMcp')}
            </button>
            <button
              type="button"
              onClick={() => setDiscoveryConnectMode('docker')}
              className={`px-3 py-1.5 text-xs rounded border transition-colors ${
                discoveryConnectMode === 'docker'
                  ? 'bg-ink border-ink text-ink-fg'
                  : 'bg-paper border-control-line text-graphite hover:bg-mist-soft'
              }`}
            >
              Docker
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3">
            <label className="block">
              <span className="text-xs text-ash">{t('adminUi.serverId')}</span>
              <input
                type="text"
                value={discoverForm.server_id}
                onChange={e => setDiscoverForm(f => ({ ...f, server_id: e.target.value }))}
                placeholder="my-server"
                className={`w-full bg-paper border rounded px-2 py-1.5 text-sm mt-1 ${
                  discoverServerIdHasSpaces ? 'border-danger-line' : 'border-hairline'
                }`}
              />
              {discoverServerIdHasSpaces && (
                <p className="mt-1 text-xs text-danger">{t('adminUi.serverIdCannotContainSpacesUseOr')}</p>
              )}
            </label>
            <label className="block md:col-span-2">
              <span className="text-xs text-ash">{t('adminUi.connectionType')}</span>
              <div className="flex gap-2 mt-1">
                {(discoveryConnectMode === 'docker'
                  ? ['http', 'streamable-http', 'stdio']
                  : ['http', 'streamable-http']).map(m => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDiscoverForm(f => ({ ...f, mode: m }))}
                    className={`px-3 py-1.5 text-xs rounded border transition-colors ${
                      discoverForm.mode === m
                        ? 'bg-ink border-ink text-ink-fg'
                        : 'bg-paper border-control-line text-graphite hover:bg-mist-soft'
                    }`}
                  >
                    {m === 'http' ? 'HTTP (JSON-RPC)' : m === 'streamable-http' ? t('adminUi.httpStreamable') : 'STDIO'}
                  </button>
                ))}
              </div>
            </label>

            {discoveryConnectMode === 'docker' && (
              <div className="md:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="block">
                  <span className="text-xs text-ash">{t('adminUi.scopeDockerImport')}</span>
                  <select
                    value={discoverForm.mcp_runtime_scope}
                    onChange={e => setDiscoverForm(f => ({ ...f, mcp_runtime_scope: e.target.value }))}
                    className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1"
                  >
                    <option value="project">{t('adminUi.project')}</option>
                    <option value="tenant">{t('adminUi.tenantManagement.tenant')}</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs text-ash">{t('adminUi.containerIdleTimeoutSec')}</span>
                  <input
                    type="text"
                    value={discoverForm.mcp_idle_timeout}
                    onChange={e => setDiscoverForm(f => ({ ...f, mcp_idle_timeout: e.target.value }))}
                    placeholder={t('adminUi.empty1')}
                    className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1"
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-ash">{t('adminUi.onProjectComplete')}</span>
                  <select
                    value={discoverForm.mcp_on_project_complete}
                    onChange={e => setDiscoverForm(f => ({ ...f, mcp_on_project_complete: e.target.value }))}
                    className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1"
                  >
                    <option value="remove">{t('adminUi.remove')}</option>
                    <option value="stop_only">{t('adminUi.stopOnly')}</option>
                  </select>
                </label>
              </div>
            )}

            {(discoverForm.mode === 'http' || discoverForm.mode === 'streamable-http') && (
              <>
                <label className="block md:col-span-3">
                  <span className="text-xs text-ash">{t('adminUi.connectionUrl')}</span>
                  <input
                    type="text"
                    value={discoverForm.endpoint}
                    onChange={e => setDiscoverForm(f => ({ ...f, endpoint: e.target.value }))}
                    placeholder={
                      discoveryConnectMode === 'docker'
                        ? t('adminUi.notRequiredForDockerRuntimeEndpointIs')
                        : (discoverForm.mode === 'streamable-http'
                          ? 'https://api.example.com/mcp'
                          : 'http://mcp-server:8080/mcp')
                    }
                    disabled={discoveryConnectMode === 'docker'}
                    className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1"
                  />
                </label>
                <div className="md:col-span-3">
                  <span className="text-xs text-ash block mb-1.5">{t('adminUi.headers')}</span>
                  <HeadersEditor
                    headers={discoverForm.headers}
                    onChange={h => setDiscoverForm(f => ({ ...f, headers: h }))}
                  />
                </div>
              </>
            )}

            {discoverForm.mode === 'stdio' && (
              <div className="md:col-span-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs text-ash">{t('adminUi.dockerImage')}</span>
                    <input
                      type="text"
                      value={discoverForm.image}
                      onChange={e => setDiscoverForm(f => ({ ...f, image: e.target.value }))}
                      placeholder="mcp/context7"
                      className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-ash">{t('adminUi.containerEnvVarsKeyValue')}</span>
                    <input
                      type="text"
                      value={discoverForm.docker_env_vars_raw}
                      onChange={e => setDiscoverForm(f => ({ ...f, docker_env_vars_raw: e.target.value }))}
                      placeholder="MCP_TRANSPORT=stdio, API_KEY=xxx"
                      className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1"
                    />
                  </label>
                  <label className="block md:col-span-2">
                    <span className="text-xs text-ash">{t('adminUi.containerArgsSpaceSeparated')}</span>
                    <input
                      type="text"
                      value={discoverForm.docker_cmd_args_raw}
                      onChange={e => setDiscoverForm(f => ({ ...f, docker_cmd_args_raw: e.target.value }))}
                      placeholder="/workspace"
                      className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1"
                    />
                  </label>
                </div>
              </div>
            )}

            <label className="block">
              <span className="text-xs text-ash">{t('adminUi.timeoutSec')}</span>
              <input
                type="number"
                value={discoverForm.timeout_seconds}
                onChange={e => setDiscoverForm(f => ({ ...f, timeout_seconds: Number(e.target.value) || 30 }))}
                min={1}
                max={300}
                className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1"
              />
            </label>
          </div>
          <div className="flex items-center gap-2 mt-3">
            <button
              type="button"
              onClick={onDiscover}
              disabled={discovering || discoverServerIdHasSpaces}
              className="px-3 py-1.5 text-xs bg-action text-action-fg hover:bg-action-hover rounded disabled:opacity-50"
            >
              {discovering ? t('adminUi.mcpDiscoveryPanel.discovering') : t('adminUi.discoverTools')}
            </button>
            <button
              type="button"
              onClick={onImport}
              disabled={importSaving || discoveredTools.length === 0}
              className="px-3 py-1.5 text-xs bg-action text-action-fg hover:bg-action-hover rounded disabled:opacity-50"
            >
              {importSaving ? t('adminUi.importing') : t('adminUi.importSelected')}
            </button>
          </div>

          {discoveredTools.length > 0 && (
            <div className="mt-3 border border-hairline rounded">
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
      )}
    </div>
  )
}
