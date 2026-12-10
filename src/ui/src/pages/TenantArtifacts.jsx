import { useCallback, useEffect, useRef, useState } from 'react'
import { maskBrand } from '../utils/brand'
import { Download, Eye, FileText, FolderOpen, Pencil, RefreshCw, Trash2, Upload, X } from 'lucide-react'

import FilePreview from '../components/FilePreview'
import { useAuth } from '../hooks/useAuth.jsx'
import { useUploadLimits } from '../hooks/useUploadLimits'
import { formatAttachmentBytes, mergeAttachmentFiles } from '../utils/attachmentFiles'
import { isPreviewable } from '../utils/filePreview'
import { apiFetch, openPresignedDownload, readApiError } from '../utils_api'
import { notify } from '../utils_notify'
import { useTranslation } from '../localization/useTranslation'
import { adminApiDetail, artifactFileLabels } from '../localization/adminEntityCopy'

const sizeHint = (limits) => formatAttachmentBytes(limits.maxBytes)
const INPUT_CLASS =
  'w-full bg-paper border border-control-line rounded px-3 py-2 text-sm text-ink placeholder:text-ash'
const LABEL_CLASS = 'block text-xs text-ash mb-1'

function TextField({ id, label, value, onChange, placeholder, disabled }) {
  return (
    <div>
      <label className={LABEL_CLASS} htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={INPUT_CLASS}
      />
    </div>
  )
}

async function downloadWithAuth(downloadUrl, notifyFn, t) {
  if (!downloadUrl) return
  try {
    await openPresignedDownload(downloadUrl)
  } catch (err) {
    console.error('Download failed:', err)
    notifyFn({
      title: t('adminUi.downloadFailed'),
      message: String(err).slice(0, 300),
      variant: 'error',
      ttl: 6000,
    })
  }
}

/** Click-or-drop picker. `multiple` is the create dropzone; compact stays one-file replace. */
function FilePicker({ file, files, onPick, disabled, label, compact = false, multiple = false }) {
  const t = useTranslation()
  const inputRef = useRef(null)
  const [dragOver, setDragOver] = useState(false)
  const limits = useUploadLimits()
  const selected = multiple ? (files || []) : (file ? [file] : [])

  const pick = (incoming) => {
    const list = Array.from(incoming || []).filter(Boolean)
    if (!list.length) return
    const { files: merged, rejected } = mergeAttachmentFiles(multiple ? selected : [], list, limits)
    if (rejected.length) {
      notify({
        title: t('adminUi.fileRejected'),
        message:
          rejected[0].reason === 'max_files'
            ? t('adminUi.tooManyFiles', { max: limits.maxFiles })
            : t('adminUi.fileTooLarge', { size: sizeHint(limits) }),
        variant: 'error',
        ttl: 6000,
      })
    }
    if (!multiple) {
      if (merged[0]) onPick(merged[0])
      return
    }
    onPick(merged)
  }
  const open = () => {
    if (!disabled) inputRef.current?.click()
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          open()
        }
      }}
      onDragEnter={(e) => { e.preventDefault(); setDragOver(true) }}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false) }}
      onDrop={(e) => {
        e.preventDefault()
        setDragOver(false)
        if (!disabled) pick(e.dataTransfer.files)
      }}
      className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed text-center transition-colors focus:outline-none focus:border-ink ${
        compact ? 'min-h-[68px] px-4 py-3' : 'min-h-[132px] px-6 py-6'
      } ${
        disabled
          ? 'border-hairline bg-canvas cursor-not-allowed'
          : dragOver
            ? 'border-info-line bg-info-soft cursor-pointer'
            : selected.length
              ? 'border-success-line bg-success-soft hover:border-success cursor-pointer'
              : 'border-hairline bg-canvas hover:border-info cursor-pointer'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple={multiple}
        tabIndex={-1}
        className="hidden"
        disabled={disabled}
        onChange={(e) => {
          pick(e.target.files)
          e.target.value = ''
        }}
      />
      {selected.length && !multiple ? (
        <>
          <FileText className={compact ? 'w-4 h-4 text-success' : 'w-7 h-7 text-success'} />
          <p className="mt-1 text-sm text-ink font-mono break-all">{selected[0].name}</p>
          <p className="text-xs text-ash">{formatAttachmentBytes(selected[0].size)}{t('adminUi.clickToReplace')}</p>
        </>
      ) : (
        <>
          {!compact && (
            <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-paper border border-hairline">
              <Upload className="w-5 h-5 text-ash" />
            </div>
          )}
          <p className="text-sm text-ink">{compact ? t('adminUi.dropAReplacementFile') : t('adminUi.dropFilesHere')}</p>
          <p className="text-xs text-ash">{t('adminUi.orClickToBrowse')}</p>
        </>
      )}
    </div>
  )
}

function ArtifactCard({ artifact, saving, onSaveMeta, onReplace, onDelete, onView }) {
  const t = useTranslation()
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [file, setFile] = useState(null)

  const openEditor = () => {
    setTitle(artifact.title || '')
    setDescription(artifact.description == null ? '' : String(artifact.description))
    setFile(null)
    setEditing(true)
  }

  const savingMeta = !!saving[`meta:${artifact.id}`]
  const savingFile = !!saving[`replace:${artifact.id}`]
  const deleting = !!saving[`del:${artifact.id}`]
  const viewable = isPreviewable(artifact.filename)
  const labels = artifactFileLabels(t, artifact.filename)

  return (
    <div className="bg-paper border border-hairline rounded-lg p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          {viewable ? (
            <button
              onClick={() => onView(artifact)}
              className="text-sm font-semibold text-ink break-words text-left hover:text-info hover:underline"
              title={labels.view}
            >
              {maskBrand(artifact.title) || maskBrand(artifact.filename)}
            </button>
          ) : (
            <div className="text-sm font-semibold text-ink break-words">
              {maskBrand(artifact.title) || maskBrand(artifact.filename)}
            </div>
          )}
          <div className="text-xs text-ash mt-1 break-all font-mono">
            {maskBrand(artifact.filename)}
            {artifact.size_bytes != null && (
              <span className="font-sans"> ({formatAttachmentBytes(artifact.size_bytes)})</span>
            )}
          </div>
          {artifact.description ? (
            <div className="text-xs text-graphite mt-2 break-words line-clamp-2">{maskBrand(artifact.description)}</div>
          ) : null}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {viewable && (
            <button
              onClick={() => onView(artifact)}
              title={labels.view}
              className="text-xs px-3 py-2 bg-action text-action-fg hover:bg-action-hover rounded flex items-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" />
              {t('adminUi.view')}
            </button>
          )}
          <button
            onClick={() => downloadWithAuth(artifact.download_url, notify, t)}
            title={t('adminUi.download')}
            className="text-xs px-3 py-2 bg-paper border border-hairline hover:bg-mist-soft rounded flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            {t('adminUi.download')}
          </button>
          <button
            onClick={() => (editing ? setEditing(false) : openEditor())}
            aria-expanded={editing}
            className="text-xs px-3 py-2 bg-paper border border-hairline hover:bg-mist-soft rounded flex items-center gap-1.5"
          >
            {editing ? <X className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
            {editing ? t('adminUi.close') : t('adminUi.edit')}
          </button>
          <button
            onClick={() => onDelete(artifact.id)}
            disabled={deleting}
            title={t('adminUi.delete')}
            className="text-xs px-2.5 py-2 bg-danger-soft hover:bg-danger-soft disabled:bg-mist rounded"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {editing && (
        <div className="mt-4 pt-4 border-t border-hairline space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <TextField
              id={`title-${artifact.id}`}
              label={t('adminUi.title')}
              value={title}
              onChange={setTitle}
              placeholder={maskBrand(artifact.filename)}
              disabled={savingMeta}
            />
            <TextField
              id={`desc-${artifact.id}`}
              label={t('adminUi.description')}
              value={description}
              onChange={setDescription}
              placeholder={t('adminUi.whatAgentsShouldUseThisFor')}
              disabled={savingMeta}
            />
          </div>
          <button
            onClick={async () => {
              if (await onSaveMeta(artifact.id, { title, description })) setEditing(false)
            }}
            disabled={savingMeta}
            className="px-3 py-2 text-sm bg-action text-action-fg hover:bg-action-hover disabled:bg-mist disabled:text-ash rounded"
          >
            {savingMeta ? t('adminUi.saving') : t('adminUi.saveDetails')}
          </button>

          <div className="pt-3 border-t border-hairline">
            <div className={LABEL_CLASS}>{t('adminUi.replaceFile')}</div>
            <FilePicker
              compact
              file={file}
              onPick={setFile}
              disabled={savingFile}
              label={labels.replace}
            />
            <button
              onClick={async () => {
                if (await onReplace(artifact.id, file)) setEditing(false)
              }}
              disabled={!file || savingFile}
              className="mt-2 px-3 py-2 text-xs bg-paper border border-hairline hover:bg-mist-soft disabled:opacity-50 rounded"
            >
              {savingFile ? t('adminUi.replacing') : t('adminUi.replace')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function TenantArtifacts() {
  const t = useTranslation()
  const { user } = useAuth()
  const tenantId = user?.tenant_id || ''
  const limits = useUploadLimits()

  const [artifacts, setArtifacts] = useState([])
  const [listTruncated, setListTruncated] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setError] = useState(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const [saving, setSaving] = useState({})
  const [previewing, setPreviewing] = useState(null)

  const [createFiles, setCreateFiles] = useState([])
  const error = loadError && adminApiDetail(t, loadError, 'adminUi.failedToLoadTenantArtifacts')

  const fetchArtifacts = useCallback(async () => {
    if (!tenantId) {
      setError({ translationKey: 'adminUi.yourAccountIsNotBoundToA' })
      setArtifacts([])
      setListTruncated(false)
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)
    try {
      const res = await apiFetch(`/tenants/${tenantId}/artifacts`)
      if (!res.ok) {
        throw await readApiError(res)
      }
      const data = await res.json()
      setArtifacts(data.artifacts || [])
      setListTruncated(Boolean(data.truncated))
    } catch (err) {
      setError(err)
      setListTruncated(false)
    } finally {
      setLoading(false)
    }
  }, [tenantId, refreshTick])

  useEffect(() => {
    fetchArtifacts()
  }, [fetchArtifacts])

  /** Runs one mutation with a busy flag, toast on both paths, list refresh on success. */
  const runMutation = async (key, request, labels) => {
    setSaving((prev) => ({ ...prev, [key]: true }))
    try {
      const res = await request()
      if (!res.ok) {
        const e = await res.json().catch(() => ({}))
        throw new Error(e.detail || labels.failure)
      }
      notify({ title: labels.successTitle, message: labels.success, variant: 'success', ttl: 2500 })
      setRefreshTick((t) => t + 1)
      return true
    } catch (err) {
      notify({ title: labels.failure, message: maskBrand(String(err).slice(0, 300)), variant: 'error', ttl: 6000 })
      return false
    } finally {
      setSaving((prev) => ({ ...prev, [key]: false }))
    }
  }

  const createArtifact = async () => {
    if (!tenantId || !createFiles.length) return
    const fd = new FormData()
    createFiles.forEach((file) => fd.append('files', file, file.name))

    const n = createFiles.length
    const ok = await runMutation(
      'create',
      () => apiFetch(`/tenants/${tenantId}/artifacts`, { method: 'POST', body: fd }),
      {
        successTitle: 'Uploaded',
        success: n === 1 ? 'Tenant artifact created.' : `${n} tenant artifacts created.`,
        failure: 'Upload failed',
      }
    )
    if (ok) setCreateFiles([])
  }

  const saveMeta = (artifactId, draft) =>
    runMutation(
      `meta:${artifactId}`,
      () =>
        apiFetch(`/tenants/${tenantId}/artifacts/${artifactId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: draft.title.trim() ? draft.title.trim() : null,
            description: draft.description.trim() ? draft.description.trim() : null,
          }),
        }),
      { successTitle: 'Saved', success: 'Artifact details updated.', failure: 'Save failed' }
    )

  const replaceFile = (artifactId, file) => {
    if (!file) return Promise.resolve(false)
    const fd = new FormData()
    fd.append('files', file, file.name)
    return runMutation(
      `replace:${artifactId}`,
      () => apiFetch(`/tenants/${tenantId}/artifacts/${artifactId}`, { method: 'PATCH', body: fd }),
      { successTitle: 'Replaced', success: 'Artifact file replaced.', failure: 'Replace failed' }
    )
  }

  const deleteArtifact = (artifactId) => {
    if (!confirm(t('adminUi.deleteThisTenantArtifactAgentsWillNo'))) return
    return runMutation(
      `del:${artifactId}`,
      () => apiFetch(`/tenants/${tenantId}/artifacts/${artifactId}`, { method: 'DELETE' }),
      { successTitle: 'Deleted', success: 'Artifact deleted.', failure: 'Delete failed' }
    )
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">

      <main className="max-w-4xl mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-3">
          <h1 className="text-xl font-bold flex items-center gap-2">
            <FolderOpen className="w-5 h-5" />
            {t('adminUi.tenantArtifacts')}
          </h1>
          <button
            onClick={() => setRefreshTick((t) => t + 1)}
            disabled={loading}
            className="px-3 py-1.5 text-xs bg-paper border border-hairline hover:bg-mist-soft rounded flex items-center gap-1 disabled:opacity-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t('adminUi.refresh')}
          </button>
        </div>

        <p className="text-sm text-ash leading-relaxed mb-2">
          {t('adminUi.aSharedCabinetForTheWholeTenant')} <code className="text-graphite">tenant_artifact_list</code> {t('adminUi.andReadThemWith')} <code className="text-graphite">tenant_artifact_fetch</code>{t('adminUi.unlikeProjectChatAttachmentsNothingHereIs')} <span className="text-graphite">{t('adminUi.view')}</span> {t('adminUi.toReadAFileInPlaceText')}
        </p>
        <p className="text-xs text-ash mb-4">
          {t('adminUi.anyTypeUpToPerFileTenantId', { size: sizeHint(limits) })}{' '}
          <span className="font-mono text-ash">{tenantId || 'N/A'}</span>
        </p>

        {error && (
          <div className="bg-danger-soft border border-danger-line text-danger px-4 py-2 rounded mb-4 text-sm">
            {maskBrand(error)}
          </div>
        )}
        {loading && <div className="text-ash text-sm">{t('adminUi.loading')}</div>}

        {!loading && !error && (
          <>
            <section className="bg-paper border border-hairline rounded-lg p-4 mb-6">
              <h2 className="text-sm font-semibold text-ink mb-3">{t('adminUi.uploadArtifacts')}</h2>
              <div className="space-y-3">
                <FilePicker
                  multiple
                  files={createFiles}
                  onPick={setCreateFiles}
                  disabled={!!saving.create}
                  label={t('adminUi.chooseFilesToUpload')}
                />
                {createFiles.length > 0 && (
                  <ul className="space-y-1">
                    {createFiles.map((file, index) => (
                      <li
                        key={`${file.name}:${file.size}:${file.lastModified}`}
                        className="flex items-center justify-between gap-2 text-xs text-graphite font-mono bg-canvas border border-hairline rounded px-2 py-1.5"
                      >
                        <span className="truncate">
                          {file.name}
                          <span className="font-sans text-ash"> ({formatAttachmentBytes(file.size)})</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setCreateFiles((prev) => prev.filter((_, i) => i !== index))}
                          className="shrink-0 text-ash hover:text-ink"
                          aria-label={t('adminUi.removeNamedFile', { name: file.name })}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  onClick={createArtifact}
                  disabled={!createFiles.length || !!saving.create}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm bg-action text-action-fg hover:bg-action-hover disabled:bg-mist disabled:text-ash rounded"
                >
                  <Upload className="w-4 h-4" />
                  {saving.create
                    ? t('adminUi.uploading')
                    : createFiles.length > 1
                      ? t('adminUi.uploadFiles', { length: createFiles.length })
                      : t('adminUi.upload')}
                </button>
              </div>
            </section>

            <h2 className="text-sm font-semibold text-ink mb-3">
              {t('adminUi.sharedFiles')}
              {artifacts.length > 0 && <span className="text-ash font-normal"> ({artifacts.length})</span>}
            </h2>

            {listTruncated && (
              <p className="text-sm text-warning mb-3">
                {t('adminUi.listTruncatedToTheNewestFilesOlder')}
              </p>
            )}

            {artifacts.length === 0 ? (
              <div className="bg-paper border border-dashed border-hairline rounded-lg px-4 py-8 text-center">
                <FileText className="w-7 h-7 text-ash mx-auto" />
                <p className="text-sm text-graphite mt-3">{t('adminUi.noSharedFilesYet')}</p>
                <p className="text-xs text-ash mt-1">
                  {t('adminUi.useTheUploadPanelAboveToAdd')}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {artifacts.map((a) => (
                  <ArtifactCard
                    key={a.id}
                    artifact={a}
                    saving={saving}
                    onSaveMeta={saveMeta}
                    onReplace={replaceFile}
                    onDelete={deleteArtifact}
                    onView={setPreviewing}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {previewing && (
        <FilePreview
          filename={previewing.filename}
          previewUrl={previewing.preview_url}
          downloadUrl={previewing.download_url}
          onClose={() => setPreviewing(null)}
        />
      )}
    </div>
  )
}
