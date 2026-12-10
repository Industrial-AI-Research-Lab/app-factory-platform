import { maskBrand } from '../../utils/brand'
import McpBuiltImagesPanel from './McpBuiltImagesPanel'
import McpDiscoveredToolsPanel from './McpDiscoveredToolsPanel'
import McpZipBuildConsole from './McpZipBuildConsole'
import McpZipDockerfileList from './McpZipDockerfileList'
import McpZipDropzone from './McpZipDropzone'
import McpZipWizardStepper from './McpZipWizardStepper'
import { useTranslation } from '../../localization/useTranslation'

export default function McpZipImportPanel({ zip, discover, onContinueFromZip }) {
  const t = useTranslation()
  const imageTag = zip.buildStatus?.image_tag || zip.previewImageTag
  const buildDone = zip.buildStatus?.status === 'ready'
  const isReady = buildDone
  const buildInFlight = zip.busy
    || zip.buildStatus?.status === 'building'
    || zip.buildStatus?.status === 'image_ready'
    || zip.buildStatus?.status === 'smoke_running'
  const isBuilding = buildInFlight
  const buildBlocked = zip.isCandidateBuildBlocked?.() ?? false
  const canUpload = Boolean(zip.serverId?.trim() && zip.zipFile) && !zip.busy && !zip.uploading
  const canAnalyze = Boolean(zip.uploadId && zip.serverId?.trim()) && !zip.busy && !zip.uploading
  const canBuild = Boolean(zip.formReady && zip.uploadId) && !buildInFlight && !zip.uploading && !buildBlocked
  const httpMode = zip.mode === 'streamable-http'
  const showLog = zip.buildLog || isBuilding || zip.buildStatus?.status === 'build_failed'
    || zip.buildStatus?.status === 'smoke_failed'
  const buildFailed = zip.buildStatus?.status === 'build_failed' || zip.buildStatus?.status === 'smoke_failed'
  const showWizard = zip.wizardStep >= 2 || zip.uploadId || zip.zipFile
  const serverIdLocked = Boolean(zip.uploadId)

  const handleContinue = () => {
    const payload = zip.getConnectPayload()
    onContinueFromZip?.(payload, imageTag)
  }

  const matchingDiscovery = isReady && imageTag && discover?.matchesZipDiscovery(zip.getConnectPayload(), imageTag)
  const discovering = matchingDiscovery && discover.discovering
  const showDiscovered = matchingDiscovery && (discovering || discover.discoveredTools.length > 0)

  const handleConnectChange = (setValue, field, value) => {
    if (discovering && !discover.matchesZipDiscovery(zip.getConnectPayload({ [field]: value }), imageTag)) {
      discover.cancelPendingZipDiscovery()
    }
    setValue(value)
  }

  return (
    <div className="space-y-4 mb-6">
      <div className="bg-paper border border-hairline rounded-lg">
        <div className="px-4 py-3 border-b border-hairline flex items-center justify-between gap-2">
          <div>
            <span className="text-sm font-semibold">{t('adminUi.importMcpFromZip')}</span>
            <p className="text-xs text-ash mt-0.5">
              {t('adminUi.tenantAdminOnlyServerIdFromZip')}
            </p>
          </div>
          <button
            type="button"
            onClick={zip.resetWizard}
            className="text-xs text-ash hover:text-ink shrink-0"
          >
            {t('adminUi.reset')}
          </button>
        </div>

        <div className="px-4 pb-4 pt-3">
          <section className="p-3 rounded border border-hairline bg-mist-soft space-y-3">
            <label className="block">
              <span className="text-xs text-ash">{t('adminUi.serverIdRequired')}</span>
              <input
                type="text"
                value={zip.serverId}
                onChange={e => zip.setServerId(e.target.value)}
                placeholder="mcp-time"
                disabled={zip.uploading || isBuilding || serverIdLocked}
                className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1 font-mono disabled:opacity-50"
              />
              <p className="text-xs text-ash mt-1">
                {serverIdLocked
                  ? t('adminUi.lockedAfterUploadSoAnalyzeBuildStay')
                  : t('adminUi.fromZipNameWithZipSuffixE')}
              </p>
            </label>
            <div className="text-xs text-ash font-medium">{t('adminUi.zipArchive')}</div>
            <McpZipDropzone zip={zip} />
            {(zip.statusHint || (zip.zipFile && !zip.uploadId && !zip.busy)) && (
              <p className="text-xs text-violet bg-violet-soft border border-violet-line rounded px-2 py-1.5">
                {zip.statusHint || t('adminUi.zipSelectedWaitingForUpload')}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!canUpload}
                onClick={() => zip.uploadZip(null, { autoScan: true })}
                className="text-xs px-3 py-1.5 rounded bg-action hover:bg-action-hover text-action-fg disabled:opacity-40"
              >
                {t('adminUi.uploadAndScan')}
              </button>
              <button
                type="button"
                disabled={!canAnalyze}
                onClick={zip.discoverDockerfile}
                className="text-xs px-3 py-1.5 rounded border border-hairline text-ink hover:bg-mist-soft disabled:opacity-40"
              >
                {t('adminUi.scanDockerfiles')}
              </button>
            </div>
          </section>

          {showWizard && (
            <>
              <div className="mt-4">
                <McpZipWizardStepper currentStep={zip.wizardStep} />
              </div>

              <div className="h-1.5 w-full bg-mist rounded-full overflow-hidden my-4">
                <div
                  className={`h-full transition-all duration-500 ${
                    buildFailed ? 'bg-danger-soft' : 'bg-violet'
                  }`}
                  style={{ width: `${zip.progressPercent}%` }}
                />
              </div>
            </>
          )}

          {zip.archiveWarnings?.length > 0 && (
            <div className="mt-3 text-xs text-warning bg-warning-soft border border-warning-line rounded px-2 py-1.5 space-y-1">
              {zip.archiveWarnings.map((w, idx) => (
                <p key={`${w.code}-${idx}`}>{maskBrand(w.message)}</p>
              ))}
            </div>
          )}

          {zip.error && (
            <div className="mt-3 text-xs text-danger bg-danger-soft border border-danger-line rounded px-2 py-1.5">
              {maskBrand(zip.error)}
            </div>
          )}

          {showWizard && (
            <section className="mt-4 space-y-4">
              <div className="p-3 rounded border border-hairline bg-mist-soft space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-ash font-medium">{t('adminUi.dockerfileCandidates')}</span>
                  <button
                    type="button"
                    disabled={!zip.uploadId || zip.busy}
                    onClick={zip.discoverDockerfile}
                    className="text-xs text-violet hover:underline disabled:opacity-50"
                  >
                    {t('adminUi.reScanArchive')}
                  </button>
                </div>
                <McpZipDockerfileList
                  candidates={zip.candidates}
                  selectedPath={zip.selectedDockerfile}
                  onSelect={zip.setSelectedDockerfile}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs text-ash">{t('adminUi.modeRequired')}</span>
                  <select
                    value={zip.mode}
                    onChange={e => handleConnectChange(zip.setMode, 'mode', e.target.value)}
                    disabled={zip.busy && isBuilding}
                    className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1"
                  >
                    <option value="">{t('adminUi.select')}</option>
                    <option value="streamable-http">{t('adminUi.httpStreamable')}</option>
                    <option value="stdio">{t('adminUi.stdioDockerImage')}</option>
                  </select>
                </label>
                {httpMode && (
                  <label className="block">
                    <span className="text-xs text-ash">{t('adminUi.containerListenPortRequired')}</span>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={zip.containerPort}
                      onChange={e => handleConnectChange(zip.setContainerPort, 'container_port', e.target.value)}
                      placeholder="8080"
                      disabled={zip.busy && isBuilding}
                      className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1"
                    />
                  </label>
                )}
              </div>
              {httpMode && (
                <label className="block">
                  <span className="text-xs text-ash">{t('adminUi.httpPathRequired')}</span>
                  <input
                    type="text"
                    value={zip.endpointPath}
                    onChange={e => handleConnectChange(zip.setEndpointPath, 'path', e.target.value)}
                    placeholder="/mcp"
                    disabled={zip.busy && isBuilding}
                    className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1 font-mono"
                  />
                </label>
              )}

              <label className="block">
                <span className="text-xs text-ash">{t('adminUi.imageTag')}</span>
                <input
                  type="text"
                  readOnly
                  value={imageTag || ''}
                  placeholder={t('adminUi.setAfterBuild')}
                  className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1 font-mono text-ash"
                />
              </label>

              {zip.wizardStep >= 3 && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!canBuild}
                    onClick={zip.startBuild}
                    className="px-4 py-2 text-xs bg-action text-action-fg hover:bg-action-hover rounded disabled:opacity-50"
                  >
                  {isBuilding ? t('adminUi.buildingAndTesting') : t('adminUi.buildAndTest')}
                </button>
                {buildBlocked && (
                  <span className="text-xs text-danger">{t('adminUi.fixPreflightIssuesBeforeBuilding')}</span>
                )}
              </div>
            )}

              {showLog && (
                <McpZipBuildConsole
                  buildLog={zip.buildLog}
                  buildStatus={zip.buildStatus}
                  busy={zip.busy}
                  onCopy={zip.copyBuildLog}
                />
              )}
            </section>
          )}

          {isReady && imageTag && (
            <section className="mt-4 p-4 rounded-lg border border-success-line bg-success-soft space-y-3">
              <p className="text-sm text-success">
                {zip.buildStatus?.status === 'ready'
                  ? t('adminUi.imageIsReadyAndSmokeDiscoverFound')
                  : t('adminUi.imageBuiltSuccessfullyDiscoverToolsBelowThen')}
              </p>
              {/* imageTag is a real Docker registry tag ("AppFactory-mcp/{tenant}/...",
                  mcp_package_storage.py's MCP_BUILT_IMAGE_TAG_PREFIX) that onContinueFromZip
                  registers and McpBuiltImagesPanel's delete flow later runs `docker rmi`
                  against — masking the display would show a tag that doesn't exist in the
                  registry, same reasoning as the raw image_tag in McpBuiltImagesPanel.jsx. */}
              <p className="text-xs font-mono text-success break-all">{imageTag}</p>
              {zip.buildStatus.discover_tool_count != null && !showDiscovered && (
                <p className="text-xs text-success">
                  {zip.buildStatus.discover_tool_count} {t('adminUi.toolSFoundInSmokeRun')}
                </p>
              )}
              <button
                type="button"
                onClick={handleContinue}
                disabled={discovering}
                className="px-4 py-2 text-sm bg-action text-action-fg hover:bg-action-hover rounded disabled:opacity-50"
              >
                {discovering ? t('adminUi.discoveringTools') : t('adminUi.continueToAddAndConfigure')}
              </button>
              {showDiscovered && (
                <McpDiscoveredToolsPanel
                  discoveredTools={discover.discoveredTools}
                  selectedDiscovered={discover.selectedDiscovered}
                  onToggleAllDiscovered={discover.toggleAllDiscovered}
                  onDiscoveredCheckChange={discover.onDiscoveredCheckChange}
                  onImport={discover.importDiscoveredTools}
                  importSaving={discover.importSaving}
                  discovering={discovering}
                />
              )}
            </section>
          )}
        </div>
      </div>

      <McpBuiltImagesPanel zip={zip} />
    </div>
  )
}
