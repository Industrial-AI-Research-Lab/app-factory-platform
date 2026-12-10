import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { useState } from 'react'
import { Download, Eye, FileText } from 'lucide-react'

import FilePreview from '../FilePreview'
import { archiveRefPath, downloadGeneratedArtifact } from '../monitor/generatedArtifactFiles'
import { formatAttachmentBytes } from '../../utils/attachmentFiles'
import { maskBrand } from '../../utils/brand'
import { apiFetch, openPresignedDownload } from '../../utils_api'
import { notify } from '../../utils_notify'
import { triggerBlobDownload } from '../../utils/exportBytes'

const PREVIEW_LIMIT = 5

export default function GeneratedFilesCard({ message, projectId }) {
  const t = useTranslation()
  const { locale } = useLocaleFormat()
  const files = Array.isArray(message?.files) ? message.files : []
  const [expanded, setExpanded] = useState(false)
  const [previewing, setPreviewing] = useState(null)

  if (files.length === 0) return null

  const visible = expanded || files.length <= PREVIEW_LIMIT
    ? files
    : files.slice(0, PREVIEW_LIMIT)
  const hidden = Math.max(0, files.length - PREVIEW_LIMIT)

  const downloadOne = async (file) => {
    try {
      const artifact = await resolveArtifactForActions(file, projectId)
      await downloadGeneratedArtifact(artifact, projectId, {
        openDownload: openPresignedDownload,
        saveBlob: triggerBlobDownload,
      })
    } catch (err) {
      notify({
        titleKey: 'projectsUi.shared.downloadFailed',
        error: err,
        variant: 'error',
        ttl: 6000,
      })
    }
  }

  const viewOne = async (file) => {
    try {
      const artifact = await resolveArtifactForActions(file, projectId)
      if (artifact.spilled && artifact.archive_ref_id) {
        setPreviewing({
          path: artifact.path,
          previewUrl: archiveRefPath(projectId, artifact.archive_ref_id, 'content'),
          downloadUrl: archiveRefPath(projectId, artifact.archive_ref_id, 'download-url'),
        })
        return
      }
      if (artifact.content == null) {
        notify({
          titleKey: 'projectsUi.generatedFilesCard.previewUnavailable',
          messageKey: 'projectsUi.generatedFilesCard.noContent',
          variant: 'info',
          ttl: 4000,
        })
        return
      }
      setPreviewing({ path: artifact.path, content: artifact.content })
    } catch (err) {
      notify({
        titleKey: 'projectsUi.preview.failed',
        error: err,
        variant: 'error',
        ttl: 6000,
      })
    }
  }

  return (
    <div className="rounded-lg border border-hairline bg-paper p-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-medium text-ink">
        <FileText className="h-4 w-4 text-info" />
        {t('projectsUi.generatedFilesCard.generatedFiles')}
      </div>
      <ul className="space-y-2">
        {visible.map((file) => {
          const updated = (file.version || 1) > 1
          const sizeLabel = formatAttachmentBytes(file.size_bytes, locale)
          return (
            <li
              key={`${file.path}:${file.checkpoint_sequence}`}
              className="flex items-center justify-between gap-3 rounded-md bg-mist-soft px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-sm text-ink">{maskBrand(file.path)}</p>
                <p className="text-xs text-ash">
                  {[sizeLabel, updated ? t('projectsUi.overviewTab.updated') : null].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {!file.spilled && (
                  <button
                    type="button"
                    onClick={() => viewOne(file)}
                    className="inline-flex items-center gap-1 rounded bg-paper border border-hairline px-2.5 py-1 text-xs text-ink hover:bg-mist"
                  >
                    <Eye className="h-3.5 w-3.5" />{' '}{t('projectsUi.approvalCardV2.view')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => downloadOne(file)}
                  className="inline-flex items-center gap-1 rounded bg-paper border border-hairline px-2.5 py-1 text-xs text-ink hover:bg-mist"
                >
                  <Download className="h-3.5 w-3.5" />{' '}{t('projectsUi.filePreview.download')}
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      {!expanded && hidden > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="mt-3 text-xs text-info hover:text-info/80"
        >
          {t('projectsUi.generatedFilesCard.showMore', { count: hidden })}
        </button>
      )}
      {previewing && (
        <FilePreview
          path={previewing.path}
          filename={previewing.path}
          content={previewing.content}
          previewUrl={previewing.previewUrl}
          downloadUrl={previewing.downloadUrl}
          onClose={() => setPreviewing(null)}
        />
      )}
    </div>
  )
}

async function resolveArtifactForActions(file, projectId) {
  if (file?.spilled && file?.archive_ref_id) {
    return file
  }
  if (file?.content != null) {
    return file
  }
  // Re-fetch the project: the copy loaded with the page predates files saved since.
  const res = await apiFetch(`/projects/${projectId}`)
  if (!res.ok) {
    throw new Error(`Failed to load project artifacts (${res.status})`)
  }
  const data = await res.json()
  const match = (data.artifacts || []).find((a) => a.path === file.path)
  if (!match) {
    throw new Error(`File not found: ${file.path}`)
  }
  return match
}
