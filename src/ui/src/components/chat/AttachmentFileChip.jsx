import { useEffect, useState } from 'react'
import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { FileText, File as FileIcon, Image as ImageIcon, X } from 'lucide-react'
import { formatAttachmentBytes, isImageAttachment, isImageMime } from '../../utils/attachmentFiles'

function pickIcon({ file, mime, imageUrl }) {
  if (imageUrl || (file && isImageAttachment(file)) || isImageMime(mime)) {
    return ImageIcon
  }
  const name = (file?.name || '').toLowerCase()
  if (/\.(txt|md|json|yaml|yml|csv|py|js|ts|html|css|xml)$/.test(name)) {
    return FileText
  }
  return FileIcon
}

export default function AttachmentFileChip({
  file,
  label,
  sizeBytes,
  mime,
  imageUrl,
  onRemove,
  onClick,
  compact = false,
}) {
  const t = useTranslation()
  const { locale } = useLocaleFormat()
  const name = label || file?.name || t('chat.file')
  const size = sizeBytes != null ? formatAttachmentBytes(sizeBytes, locale) : file ? formatAttachmentBytes(file.size, locale) : ''
  const Icon = pickIcon({ file, mime, imageUrl })
  const [localThumb, setLocalThumb] = useState(null)
  useEffect(() => {
    if (imageUrl) {
      setLocalThumb(imageUrl)
      return undefined
    }
    if (file && isImageAttachment(file)) {
      const url = URL.createObjectURL(file)
      setLocalThumb(url)
      return () => URL.revokeObjectURL(url)
    }
    setLocalThumb(null)
    return undefined
  }, [file, imageUrl])
  const thumb = localThumb

  const body = (
    <>
      <div className="flex-shrink-0 w-8 h-8 rounded-md bg-paper border border-hairline overflow-hidden flex items-center justify-center">
        {thumb ? (
          <img src={thumb} alt="" className="w-full h-full object-cover" />
        ) : (
          <Icon className="w-4 h-4 text-ash" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-ink truncate max-w-[180px]">{name}</div>
        {!compact && (size || mime) && (
          <div className="text-xs text-ash truncate">
            {size}
            {mime ? (size ? ` · ${mime}` : mime) : ''}
          </div>
        )}
      </div>
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onRemove()
          }}
          className="flex-shrink-0 p-1 rounded-md text-ash hover:text-ink hover:bg-mist-soft transition-colors"
          aria-label={t('chat.removeFile', { name })}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </>
  )

  const className =
    'inline-flex items-center gap-2 max-w-[240px] px-2 py-1.5 rounded-xl bg-paper border border-hairline hover:border-ink/20 transition-colors'

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`${className} text-left`}>
        {body}
      </button>
    )
  }

  return <div className={className}>{body}</div>
}
