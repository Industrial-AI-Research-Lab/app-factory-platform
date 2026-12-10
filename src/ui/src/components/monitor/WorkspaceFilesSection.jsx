import { memo, useCallback, useState } from 'react'
import { AlertCircle, Archive, ChevronDown, ChevronRight, Database, Download, File, FileText, Folder, FolderOpen, Link2, Package, RefreshCw } from 'lucide-react'
import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { apiFetch, openPresignedDownload } from '../../utils_api'
import { notify } from '../../utils_notify'
import { savedLabel } from '../../utils/artifactMeta'
import { maskBrand } from '../../utils/brand'
import { triggerBlobDownload } from '../../utils/exportBytes'
import { Button, EmptyState, LoadingState, Panel } from '../ui'
import { downloadErrorKey, downloadWorkspaceFile, listErrorKey, rowsMatching, stoppedSavedAt, workspaceArchiveLinkPath } from './workspaceFiles'

const TOGGLE_CLASS =
  'inline-flex items-center gap-2 text-left min-w-0 rounded hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ink'
const ROW_CLASS =
  'flex flex-wrap items-center justify-between gap-3 p-4 bg-paper border border-hairline rounded-lg hover:bg-mist-soft transition-colors'
const ROW_NAME_CLASS = 'flex min-w-0 flex-[1_1_16rem] items-center gap-3'
const NOTE_CLASS = 'text-sm text-ash px-1'
const KIND_ICONS = { file: FileText, folder: Folder, link: Link2, other: File }

const SAVED_TIME = { dateStyle: 'medium', timeStyle: 'short' }

const isChecking = (workspace) => !workspace?.view && (workspace?.status === 'idle' || workspace?.status === 'loading')
const checkingKey = (workspace) =>
  workspace?.saved ? 'projectsUi.workspaceFiles.openingSaved' : 'projectsUi.workspaceFiles.checking'

function ShowSavedButton({ workspace, size }) {
  const t = useTranslation()
  return (
    <Button variant="secondary" size={size} onClick={workspace.showSaved}>
      <FolderOpen aria-hidden="true" />
      {t('projectsUi.workspaceFiles.showSaved')}
    </Button>
  )
}

// The browser opens the link and saves the ZIP as it streams in, so the tab never holds it.
export function ArchiveButton({ projectId, size }) {
  const t = useTranslation()
  const [opening, setOpening] = useState(false)
  const download = async () => {
    setOpening(true)
    try {
      await openPresignedDownload(workspaceArchiveLinkPath(projectId))
    } catch (error) {
      notify({ titleKey: 'projectsUi.artifact.zipFailed', error, variant: 'error', ttl: 6000 })
    } finally {
      setOpening(false)
    }
  }
  return (
    <Button variant="secondary" size={size} onClick={download} disabled={opening}>
      <Archive aria-hidden="true" />
      {t('projectsUi.artifactsTab.downloadAllAsZip')}
    </Button>
  )
}

function RefreshButton({ workspace, size }) {
  const t = useTranslation()
  const loading = workspace.status === 'loading'
  return (
    <Button variant="secondary" size={size} onClick={workspace.reload} disabled={loading}>
      <RefreshCw aria-hidden="true" className={loading ? 'animate-spin motion-reduce:animate-none' : undefined} />
      {t('projectsUi.projects.refresh')}
    </Button>
  )
}

export function FilesTabPlaceholder({ workspace, projectId }) {
  const t = useTranslation()
  const { formatDate } = useLocaleFormat()
  if (workspace?.status === 'error') {
    return (
      <Panel>
        <EmptyState
          icon={AlertCircle}
          title={t('projectsUi.workspaceFiles.loadFailed')}
          description={t(listErrorKey(workspace.error))}
          action={<Button variant="secondary" onClick={workspace.reload}>{t('common.retry')}</Button>}
        />
      </Panel>
    )
  }
  if (isChecking(workspace)) {
    return (
      <Panel>
        <LoadingState label={t(checkingKey(workspace))} />
      </Panel>
    )
  }
  const savedAt = stoppedSavedAt(workspace?.listing)
  if (savedAt) {
    return (
      <Panel>
        <EmptyState
          icon={Package}
          title={t('projectsUi.workspaceFiles.stopped')}
          description={t('projectsUi.workspaceFiles.stoppedSaved', { time: formatDate(savedAt, SAVED_TIME) })}
          action={(
            <div className="flex flex-wrap justify-center gap-3">
              <ShowSavedButton workspace={workspace} />
              <ArchiveButton projectId={projectId} />
            </div>
          )}
        />
      </Panel>
    )
  }
  return (
    <Panel>
      <EmptyState
        icon={Package}
        title={t('projectsUi.artifactsTab.noFilesYet')}
        description={t('projectsUi.artifactsTab.filesTheAgentsCreateAndFilesYouAttachAppearHere')}
        action={workspace?.view && <RefreshButton workspace={workspace} />}
      />
    </Panel>
  )
}

const SandboxRow = memo(function SandboxRow({ row, downloading, onDownload }) {
  const t = useTranslation()
  const { locale } = useLocaleFormat()
  const Icon = KIND_ICONS[row.kind]
  const saved = row.kind === 'file' ? savedLabel({ updated_at: row.modifiedAt, size_bytes: row.size }, { locale, t }) : null
  const reason = {
    unreadableName: t('projectsUi.workspaceFiles.reasonUnreadableName'),
    unlistedFolder: t('projectsUi.workspaceFiles.reasonUnlistedFolder'),
    link: t('projectsUi.workspaceFiles.reasonLink'),
    notRegular: t('projectsUi.workspaceFiles.reasonNotRegular'),
  }[row.reason]
  return (
    <div className={ROW_CLASS}>
      <div className={ROW_NAME_CLASS}>
        <Icon aria-hidden="true" className="w-5 h-5 text-info flex-shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink break-words">{maskBrand(row.path)}</p>
          {saved && <p className="text-xs text-ash">{saved}</p>}
          {reason && <p className="text-xs text-ash">{reason}</p>}
        </div>
      </div>
      {row.downloadable && (
        <Button variant="secondary" size="sm" onClick={() => onDownload(row)} disabled={downloading}>
          <Download aria-hidden="true" />
          {downloading ? t('projectsUi.workspaceFiles.downloading') : t('projectsUi.filePreview.download')}
        </Button>
      )}
    </div>
  )
})

export default function WorkspaceFilesSection({ projectId, workspace, query, countLabel }) {
  const t = useTranslation()
  const { formatDate } = useLocaleFormat()
  const [open, setOpen] = useState(true)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [downloading, setDownloading] = useState(() => new Set())
  const fromSaved = workspace?.view?.saved === true
  const download = useCallback(async (row) => {
    setDownloading((paths) => new Set(paths).add(row.path))
    try {
      await downloadWorkspaceFile(projectId, row.path, { fetchFn: apiFetch, saveBlob: triggerBlobDownload, saved: fromSaved })
    } catch (error) {
      notify({ titleKey: 'projectsUi.shared.downloadFailed', messageKey: downloadErrorKey(error), error, variant: 'error', ttl: 6000 })
    } finally {
      setDownloading((paths) => {
        const next = new Set(paths)
        next.delete(row.path)
        return next
      })
    }
  }, [projectId, fromSaved])

  if (workspace?.status === 'error') {
    return (
      <div role="alert" className="space-y-2 px-1 text-sm text-danger">
        <p className="font-medium">{t('projectsUi.workspaceFiles.loadFailed')}</p>
        <p>{t(listErrorKey(workspace.error))}</p>
        <Button variant="secondary" size="sm" onClick={workspace.reload}>{t('common.retry')}</Button>
      </div>
    )
  }
  if (isChecking(workspace)) {
    return <LoadingState label={t(checkingKey(workspace))} className="!justify-start !px-1 !py-0" />
  }
  const view = workspace?.view
  if (!view) {
    const savedAt = stoppedSavedAt(workspace?.listing)
    if (!savedAt) return null
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-[1_1_16rem] space-y-1">
          <h3 className="text-lg font-semibold text-ink">{t('projectsUi.workspaceFiles.stopped')}</h3>
          <p className="text-sm text-ash">
            {t('projectsUi.workspaceFiles.stoppedSaved', { time: formatDate(savedAt, SAVED_TIME) })}
          </p>
        </div>
        <ShowSavedButton workspace={workspace} size="sm" />
      </div>
    )
  }

  const files = rowsMatching(view.files, query)
  const toolResults = rowsMatching(view.toolResults, query)
  const total = view.files.length + view.toolResults.length
  const shown = files.length + toolResults.length
  const showFiles = open || (query.length > 0 && shown > 0)
  const showTools = toolsOpen || (query.length > 0 && toolResults.length > 0)

  const rows = (list) => list.map((row) => (
    <SandboxRow key={row.path} row={row} downloading={downloading.has(row.path)} onDownload={download} />
  ))

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h3 className="text-lg font-semibold text-ink">
          <button type="button" onClick={() => setOpen((value) => !value)} className={TOGGLE_CLASS} aria-expanded={showFiles}>
            {showFiles
              ? <ChevronDown aria-hidden="true" className="w-5 h-5 text-ash flex-shrink-0" />
              : <ChevronRight aria-hidden="true" className="w-5 h-5 text-ash flex-shrink-0" />}
            {t('projectsUi.workspaceFiles.titleCount', { countLabel: countLabel(shown, total, view.truncated) })}
          </button>
        </h3>
        <RefreshButton workspace={workspace} size="sm" />
      </div>
      {view.saved && view.savedAt && (
        <p className={`${NOTE_CLASS} -mt-2 mb-4`}>
          {t('projectsUi.workspaceFiles.savedNote', { time: formatDate(view.savedAt, SAVED_TIME) })}
        </p>
      )}
      {showFiles && (
        <div className="space-y-2">
          {view.truncated && (
            <p className="text-sm text-warning px-1">{t('projectsUi.workspaceFiles.truncated', { count: view.limit })}</p>
          )}
          {total === 0 && !view.truncated && <p className={NOTE_CLASS}>{t('projectsUi.workspaceFiles.empty')}</p>}
          {total > 0 && shown === 0 && <p className={NOTE_CLASS}>{t('projectsUi.workspaceFiles.noMatch')}</p>}
          {rows(files)}
          {view.toolResults.length > 0 && (
            <div className="space-y-2 pt-2">
              <h4 className="text-sm font-medium text-ink">
                <button type="button" onClick={() => setToolsOpen((value) => !value)} className={TOGGLE_CLASS} aria-expanded={showTools}>
                  {showTools
                    ? <ChevronDown aria-hidden="true" className="w-4 h-4 text-success flex-shrink-0" />
                    : <ChevronRight aria-hidden="true" className="w-4 h-4 text-success flex-shrink-0" />}
                  <Database aria-hidden="true" className="w-4 h-4 text-success flex-shrink-0" />
                  {t('projectsUi.workspaceFiles.toolOutputs', {
                    countLabel: countLabel(toolResults.length, view.toolResults.length, view.truncated),
                  })}
                </button>
              </h4>
              {showTools && (toolResults.length === 0
                ? <p className={NOTE_CLASS}>{t('projectsUi.artifactsTab.noToolOutputsMatchThisFilter')}</p>
                : rows(toolResults))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
