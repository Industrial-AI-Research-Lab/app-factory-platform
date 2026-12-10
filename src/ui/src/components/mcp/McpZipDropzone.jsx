import { useRef, useState } from 'react'
import { CheckCircle2, FileArchive, Loader2, Upload } from 'lucide-react'
import { isZipBuildInFlight } from '../../hooks/useMcpZipBuild'
import { useTranslation } from '../../localization/useTranslation'

function formatZipSize(bytes) {
  const n = Number(bytes) || 0
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`
  return `${(n / 1024).toFixed(1)} KB`
}

export default function McpZipDropzone({ zip, maxHint = '100 MB' }) {
  const t = useTranslation()
  const fileInputRef = useRef(null)
  const [dragOver, setDragOver] = useState(false)

  const onFileInputChange = (e) => {
    const f = e.target.files?.[0]
    if (f) zip.handleFileSelected(f)
    e.target.value = ''
  }

  const onDrop = (e) => {
    e.preventDefault()
    setDragOver(false)
    const f = e.dataTransfer.files?.[0]
    if (f) zip.handleFileSelected(f)
  }

  const busyUpload = zip.uploading
    || (zip.busy && zip.phase === 'analyzing')
    || isZipBuildInFlight(zip.buildStatus)

  return (
    <div className="space-y-2">
      <p className="text-xs text-ash leading-relaxed">
        {t('adminUi.githubStyle')} <code className="text-ash">.zip</code> {t('adminUi.withAnMcpServerMax')} {maxHint}{t('adminUi.dropOrPickAZipServerId')}
      </p>
      <div
        role="presentation"
        onDragEnter={e => { e.preventDefault(); setDragOver(true) }}
        onDragOver={e => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={e => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false)
        }}
        onDrop={onDrop}
        onClick={() => !busyUpload && fileInputRef.current?.click()}
        className={`relative flex min-h-[180px] flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-8 text-center cursor-pointer transition-all ${
          busyUpload
            ? 'border-violet-line bg-violet-soft'
            : dragOver
              ? 'border-violet-line bg-violet-soft'
              : zip.uploadId
                ? 'border-success-line bg-success-soft hover:border-success'
                : 'border-hairline bg-canvas hover:border-violet hover:bg-mist-soft'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          onChange={onFileInputChange}
        />

        {busyUpload ? (
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-9 h-9 animate-spin text-violet" />
            <p className="text-sm text-ink">
              {zip.uploading
                ? t('adminUi.uploadingAndExtracting')
                : isZipBuildInFlight(zip.buildStatus)
                  ? t('adminUi.buildOrSmokeInProgress')
                  : t('adminUi.scanningForDockerfiles')}
            </p>
          </div>
        ) : zip.zipFile ? (
          <div className="flex flex-col items-center gap-2 max-w-full">
            {zip.uploadId ? (
              <CheckCircle2 className="w-9 h-9 text-success" />
            ) : (
              <FileArchive className="w-9 h-9 text-ash" />
            )}
            <p className="text-sm text-ink font-mono break-all px-2">{zip.zipFile.name}</p>
            <p className="text-xs text-ash">
              {formatZipSize(zip.zipFile.size)}
              {zip.uploadId && <span className="text-success"> {t('adminUi.readyMarker')}</span>}
            </p>
            <p className="text-xs text-ash">{t('adminUi.dropOrClickToReplace')}</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-paper border border-hairline">
              <Upload className="w-6 h-6 text-ash" />
            </div>
            <p className="text-sm text-ink">{t('adminUi.dropYourZipHere')}</p>
            <p className="text-xs text-ash">{t('adminUi.orClickToBrowse')}</p>
          </div>
        )}
      </div>
    </div>
  )
}
