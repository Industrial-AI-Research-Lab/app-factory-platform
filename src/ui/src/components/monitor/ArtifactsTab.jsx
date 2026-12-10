import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { useState } from 'react'
import {
  Download,
  Database,
  ChevronDown,
  ChevronRight,
} from 'lucide-react'
import { notify } from '../../utils_notify'
import { openPresignedDownload } from '../../utils_api'
import {
  attachmentRowLabel,
  formatAttachmentBytes,
  splitAttachmentsBySource,
} from '../../utils/attachmentFiles'
import { archiveCreatedLabel } from '../../utils/artifactMeta'
import { maskBrand } from '../../utils/brand'
import FilePreview from '../FilePreview'
import AttachmentSection from './AttachmentSection'
import { archiveRefPath } from './generatedArtifactFiles'
import WorkspaceFilesSection, { ArchiveButton, FilesTabPlaceholder } from './WorkspaceFilesSection'
import { archiveAvailable, hasWorkspaceRows } from './workspaceFiles'

const TOGGLE_CLASS =
  'inline-flex items-center gap-2 text-left min-w-0 rounded hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ink'
const FILTER_INPUT_CLASS =
  'w-full bg-paper border border-hairline rounded-lg px-3 py-2 text-sm text-ink placeholder:text-ash focus:outline-none focus:ring-2 focus:ring-ink'
// The 16rem basis lets a row's buttons drop below the name when both don't fit, as on a phone.
const ROW_NAME_CLASS = 'flex min-w-0 flex-[1_1_16rem] items-center gap-3'

function nameMatches(haystack, query) {
  if (!query) return true
  return String(haystack || '').toLowerCase().includes(query)
}

export default function ArtifactsTab({ project, projectId, archiveRefs = [], workspace }) {
  const t = useTranslation()
  const { locale, formatNumber } = useLocaleFormat()
  const userAttachments = project?.user_attachments || []
  const userAttachmentsTruncated = Boolean(project?.user_attachments_truncated)
  const truncatedBySource = project?.user_attachments_truncated_by_source || {}
  const [previewing, setPreviewing] = useState(null)
  // Attachments start collapsed so long lists do not own the viewport.
  const [userFilesOpen, setUserFilesOpen] = useState(false)
  const [agentFilesOpen, setAgentFilesOpen] = useState(false)
  const [spillsOpen, setSpillsOpen] = useState(false)
  const [nameFilter, setNameFilter] = useState('')

  const query = nameFilter.trim().toLowerCase()
  const { user: byUser, agent: byAgent } = splitAttachmentsBySource(userAttachments)
  const matchesName = (item) => nameMatches(attachmentRowLabel(item), query)
  const filteredByUser = byUser.filter(matchesName)
  const filteredByAgent = byAgent.filter(matchesName)
  const filteredRefs = archiveRefs.filter((ref) =>
    nameMatches(maskBrand(ref.tool_id), query) || nameMatches(maskBrand(ref.agent_id), query) || nameMatches(maskBrand(ref.ref_id), query)
  )
  // Expand a section when the filter hits files inside a collapsed list.
  const showUserFiles = userFilesOpen || (query.length > 0 && filteredByUser.length > 0)
  const showAgentFiles = agentFilesOpen || (query.length > 0 && filteredByAgent.length > 0)
  const showSpills = spillsOpen || (query.length > 0 && filteredRefs.length > 0)

  const downloadUserAttachment = async (item) => {
    try {
      await openPresignedDownload(item.download_url)
    } catch (e) {
      notify({ titleKey: 'projectsUi.shared.downloadFailed', error: e, variant: 'error', ttl: 6000 })
    }
  }

  const downloadArchiveRef = async (ref) => {
    try {
      await openPresignedDownload(archiveRefPath(projectId, ref.ref_id, 'download-url'))
    } catch (e) {
      notify({ titleKey: 'projectsUi.shared.downloadFailed', error: e, variant: 'error', ttl: 6000 })
    }
  }

  const downloadArchiveData = async (ref) => {
    try {
      await openPresignedDownload(
        `${archiveRefPath(projectId, ref.ref_id, 'download-url')}?copy=data`
      )
    } catch (e) {
      notify({ titleKey: 'projectsUi.shared.downloadFailed', error: e, variant: 'error', ttl: 6000 })
    }
  }

  const sectionCount = (visible, total, partial = false) => {
    const shown = `${formatNumber(total)}${partial ? '+' : ''}`
    return query ? `${formatNumber(visible)}/${shown}` : shown
  }

  if (userAttachments.length === 0 && archiveRefs.length === 0 && !hasWorkspaceRows(workspace?.view)) {
    return <FilesTabPlaceholder workspace={workspace} projectId={projectId} />
  }

  return (
    <div className="bg-paper border border-hairline rounded-lg p-6 space-y-6">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
        <label className="block flex-1 min-w-0">
          <span className="sr-only">{t('projectsUi.artifactsTab.filterFilesByName')}</span>
          <input
            type="search"
            value={nameFilter}
            onChange={(e) => setNameFilter(e.target.value)}
            placeholder={t('projectsUi.artifactsTab.filterByName')}
            className={FILTER_INPUT_CLASS}
          />
        </label>
        {archiveAvailable(workspace, userAttachments.length) && <ArchiveButton projectId={projectId} />}
      </div>

      {userAttachmentsTruncated && (
        <p className="text-sm text-warning px-1">
          {t('projectsUi.artifactsTab.fileSectionsMarkedListOnlyTheirNewestFilesDownloadAll')}
        </p>
      )}

      <WorkspaceFilesSection projectId={projectId} workspace={workspace} query={query} countLabel={sectionCount} />

      <AttachmentSection
        title={t('projectsUi.artifactsTab.uploadedByUser')}
        emptyFilterText={t('projectsUi.artifactsTab.noUserUploadsMatchThisFilter')}
        iconClass="text-warning"
        items={byUser}
        filteredItems={filteredByUser}
        count={sectionCount(filteredByUser.length, byUser.length, truncatedBySource.user)}
        open={showUserFiles}
        onToggle={() => setUserFilesOpen((open) => !open)}
        onPreview={setPreviewing}
        onDownload={downloadUserAttachment}
      />

      <AttachmentSection
        title={t('projectsUi.artifactsTab.createdByAgents')}
        emptyFilterText={t('projectsUi.artifactsTab.noAgentFilesMatchThisFilter')}
        iconClass="text-violet"
        items={byAgent}
        filteredItems={filteredByAgent}
        count={sectionCount(filteredByAgent.length, byAgent.length, truncatedBySource.agent)}
        open={showAgentFiles}
        onToggle={() => setAgentFilesOpen((open) => !open)}
        onPreview={setPreviewing}
        onDownload={downloadUserAttachment}
      />

      {archiveRefs.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setSpillsOpen((open) => !open)}
            className={`${TOGGLE_CLASS} mb-3`}
            aria-expanded={showSpills}
          >
            {showSpills
              ? <ChevronDown className="w-5 h-5 text-success flex-shrink-0" />
              : <ChevronRight className="w-5 h-5 text-success flex-shrink-0" />}
            <Database className="w-5 h-5 text-success flex-shrink-0" />
            <h3 className="text-lg font-semibold text-ink">
              {t('projectsUi.artifact.toolOutputs', { countLabel: sectionCount(filteredRefs.length, archiveRefs.length) })}
            </h3>
          </button>
          {showSpills && (
            <div className="space-y-2">
              {filteredRefs.length === 0 ? (
                <p className="text-sm text-ash px-1">{t('projectsUi.artifactsTab.noToolOutputsMatchThisFilter')}</p>
              ) : filteredRefs.map((ref) => {
                const meta = [
                  ref.tool_id ? ref.agent_id : null,
                  formatAttachmentBytes(ref.size_bytes, locale),
                  ref.content_type,
                  archiveCreatedLabel(ref, { locale, t }),
                ].filter(Boolean)
                return (
                  <div
                    key={ref.ref_id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4 bg-paper border border-hairline rounded-lg hover:bg-mist-soft transition-colors"
                  >
                    <div className={ROW_NAME_CLASS}>
                      <Database className="w-5 h-5 text-success flex-shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink truncate" title={maskBrand(ref.ref_id)}>
                          {maskBrand(ref.tool_id || ref.agent_id || ref.ref_id)}
                        </p>
                        {meta.length > 0 && (
                          <p className="text-xs text-ash">{maskBrand(meta.join(' · '))}</p>
                        )}
                        {ref.preview && (
                          <p
                            className="text-xs text-ash mt-1 whitespace-pre-wrap break-words line-clamp-2"
                            title={maskBrand(ref.preview)}
                          >
                            {maskBrand(ref.preview)}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => downloadArchiveRef(ref)}
                        className="inline-flex items-center gap-1 bg-paper border border-hairline hover:bg-mist text-ink text-xs px-3 py-1.5 rounded flex-shrink-0"
                      >
                        <Download className="w-4 h-4" />{' '}{t('projectsUi.filePreview.download')}
                      </button>
                      {ref.data_copy && (
                        <button
                          onClick={() => downloadArchiveData(ref)}
                          className="inline-flex items-center gap-1 bg-paper border border-hairline hover:bg-mist text-ink text-xs px-3 py-1.5 rounded flex-shrink-0"
                        >
                          <Download className="w-4 h-4" />
                          {t('projectsUi.artifact.downloadData', { extension: ref.data_copy.format === 'geojson' ? 'geojson' : 'json' })}
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {previewing && (
        <FilePreview {...previewing} onClose={() => setPreviewing(null)} />
      )}
    </div>
  )
}
