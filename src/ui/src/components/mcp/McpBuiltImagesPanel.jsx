import { useEffect, useState } from 'react'
import { Loader2, Trash2, X } from 'lucide-react'
import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'

function DeleteImageModal({ image, onCancel, onConfirm, deleting }) {
  const t = useTranslation()
  if (!image) return null
  return (
    <div className="fixed inset-0 bg-scrim/20 flex items-center justify-center z-50 p-4">
      <div className="bg-paper border border-hairline rounded-lg w-full max-w-md p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-ink">{t('adminUi.deleteBuiltImage')}</h3>
          <button type="button" onClick={onCancel} aria-label={t('adminUi.close')} className="text-ash hover:text-ink">
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-xs text-ash mb-2">
          {t('adminUi.removesTheDatabaseRecordAndRuns')} <code className="text-graphite">docker rmi</code> {t('adminUi.onApiHost')}
        </p>
        <p className="text-xs font-mono text-ink break-all bg-canvas border border-hairline rounded px-2 py-1.5 mb-4">
          {image.image_tag}
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="px-3 py-1.5 text-xs bg-paper border border-hairline hover:bg-mist-soft rounded disabled:opacity-50"
          >
            {t('adminUi.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="px-3 py-1.5 text-xs bg-danger-fill text-danger-fg hover:bg-danger-fill-hover rounded disabled:bg-mist disabled:text-ash flex items-center gap-1"
          >
            {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            {t('adminUi.delete')}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function McpBuiltImagesPanel({ zip }) {
  const t = useTranslation()
  const { formatDate } = useLocaleFormat()
  const [pendingDelete, setPendingDelete] = useState(null)

  useEffect(() => {
    zip.fetchBuiltImages()
  }, [zip.fetchBuiltImages])

  const confirmDelete = async () => {
    if (!pendingDelete) return
    await zip.deleteBuiltImage(pendingDelete.id)
    setPendingDelete(null)
  }

  const header = (
    <div className="flex items-center justify-between gap-2">
      <div>
        <span className="text-sm font-semibold">{t('adminUi.builtImages')}</span>
        <p className="text-xs text-ash mt-0.5">
          {t('adminUi.storageOfDockerImagesBuiltFromZip')}
        </p>
      </div>
      <button
        type="button"
        onClick={zip.fetchBuiltImages}
        disabled={zip.imagesLoading}
        className="px-3 py-1.5 text-xs bg-paper border border-hairline hover:bg-mist-soft rounded disabled:opacity-50"
      >
        {zip.imagesLoading ? t('adminUi.refreshing') : t('adminUi.refresh')}
      </button>
    </div>
  )

  const body = (
    <>
      {zip.builtImages.length === 0 ? (
          <p className="text-sm text-ash">
            {t('adminUi.noImagesYetUploadAZipIn')}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {zip.builtImages.map(img => (
              <div
                key={img.id}
                className="rounded-lg border border-hairline bg-mist-soft p-3 flex flex-col gap-2"
              >
                <p className="font-mono text-xs text-ink break-all leading-snug">{img.image_tag}</p>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ash">
                  <span>{t('adminUi.server')} <span className="text-graphite">{img.server_id}</span></span>
                  <span>{formatDate(img.created_at) || '—'}</span>
                  {img.discover_tool_count != null && (
                    <span>{img.discover_tool_count} {t('adminUi.toolS')}</span>
                  )}
                </div>
                <div className="flex items-center justify-between mt-auto pt-1">
                  <span className={`text-xs ${img.in_use ? 'text-warning' : 'text-ash'}`}>
                    {img.in_use ? t('adminUi.inUseByMcpTools') : (img.status || t('adminUi.ready'))}
                  </span>
                  <button
                    type="button"
                    disabled={img.in_use || zip.busy}
                    onClick={() => setPendingDelete(img)}
                    className="text-xs text-ash hover:text-danger/80 disabled:opacity-40 flex items-center gap-1"
                    title={img.in_use ? t('adminUi.referencedByMcpTools') : t('adminUi.deleteImage')}
                  >
                    <Trash2 className="w-3.5 h-3.5" /> {t('adminUi.delete')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
    </>
  )

  return (
    <div className="bg-paper border border-hairline rounded-lg">
      <div className="px-4 py-3 border-b border-hairline">{header}</div>
      <div className="p-4">{body}</div>
      <DeleteImageModal
        image={pendingDelete}
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
        deleting={zip.busy && !!pendingDelete}
      />
    </div>
  )
}
