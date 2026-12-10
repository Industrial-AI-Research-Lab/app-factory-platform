import { useCallback, useRef, useState } from 'react'
import { Loader, Paperclip, Send, XCircle } from 'lucide-react'
import { notify } from '../../utils_notify'
import { mergeAttachmentFiles } from '../../utils/attachmentFiles'
import { useUploadLimits } from '../../hooks/useUploadLimits'
import AttachmentFileChip from './AttachmentFileChip'
import { useTranslation } from '../../localization/useTranslation'

/**
 * Modern chat composer with inline attachment chips (DeepSeek / Qwen style).
 */
export default function AttachmentComposer({
  value,
  onChange,
  onFocus,
  files = [],
  onFilesChange,
  onSubmit,
  placeholder,
  disabled = false,
  submitDisabled = false,
  loading = false,
  submitOnEnter = true,
  minRows = 1,
  maxFiles,
  maxBytes,
  variant = 'chat',
  submitMode = 'send',
  footer = null,
  className = '',
}) {
  const t = useTranslation()
  const fileInputRef = useRef(null)
  const [dragOver, setDragOver] = useState(false)
  const limits = useUploadLimits()
  const fileLimit = maxFiles ?? limits.maxFiles
  const byteLimit = maxBytes ?? limits.maxBytes

  const addFiles = useCallback(
    (incoming) => {
      if (!incoming?.length || disabled) return
      const { files: merged, rejected } = mergeAttachmentFiles(files, incoming, {
        maxFiles: fileLimit,
        maxBytes: byteLimit,
      })
      if (rejected.length) {
        const reason = rejected[0].reason
        notify({
          title: t('chat.attachFailed'),
          message:
            reason === 'max_files'
              ? t('chat.fileLimit', { count: fileLimit })
              : t('chat.fileSize', { size: Math.round(byteLimit / (1024 * 1024)) }),
          variant: 'error',
          ttl: 5000,
        })
      }
      if (merged.length !== files.length) onFilesChange?.(merged)
    },
    [byteLimit, disabled, fileLimit, files, onFilesChange, t],
  )

  const removeFile = (index) => {
    onFilesChange?.(files.filter((_, i) => i !== index))
  }

  const onKeyDown = (e) => {
    if (!submitOnEnter || e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return
    e.preventDefault()
    if (!submitDisabled && !disabled && !loading) onSubmit?.()
  }

  const onPickFiles = (e) => {
    addFiles(Array.from(e.target.files || []))
    e.target.value = ''
  }

  const onDrop = (e) => {
    e.preventDefault()
    setDragOver(false)
    if (disabled) return
    addFiles(Array.from(e.dataTransfer.files || []))
  }

  const isHome = variant === 'home'
  const shellClass = isHome
    ? 'rounded-lg border border-control-line bg-mist focus-within:ring-2 focus-within:ring-focus'
    : 'rounded-2xl border border-control-line bg-paper shadow-lg focus-within:border-focus focus-within:ring-2 focus-within:ring-focus'

  const SubmitIcon = submitMode === 'interrupt' ? XCircle : Send
  const submitClass =
    submitMode === 'interrupt'
      ? 'bg-danger-fill text-danger-fg hover:bg-danger-fill/90 disabled:bg-mist'
      : 'bg-action text-action-fg hover:bg-action-hover disabled:bg-mist'

  return (
    <div className={className}>
      <div
        className={`relative transition-colors ${shellClass} ${dragOver ? 'border-info-line bg-paper' : ''}`}
        onDragEnter={(e) => {
          e.preventDefault()
          if (!disabled) setDragOver(true)
        }}
        onDragOver={(e) => {
          e.preventDefault()
          if (!disabled) setDragOver(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false)
        }}
        onDrop={onDrop}
      >
        {dragOver && !disabled && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-info-soft border-2 border-dashed border-info-line">
            <span className="text-sm text-info">{t('chat.dropFiles')}</span>
          </div>
        )}

        {files.length > 0 && (
          <div className={`flex flex-wrap gap-2 px-3 pt-3 ${isHome ? 'pb-1' : 'pb-2'}`}>
            {files.map((file, index) => (
              <AttachmentFileChip
                key={`${file.name}-${file.size}-${file.lastModified}`}
                file={file}
                onRemove={() => removeFile(index)}
                compact={isHome}
              />
            ))}
          </div>
        )}

        <textarea
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          onFocus={onFocus}
          onKeyDown={onKeyDown}
          placeholder={placeholder ?? t('chat.placeholder')}
          rows={minRows}
          disabled={disabled}
          className={`w-full resize-none bg-transparent text-ink placeholder:text-ash focus:outline-none ${
            isHome ? 'px-4 py-3 text-base min-h-[8rem]' : 'px-4 py-3 text-base min-h-[52px] max-h-[200px]'
          }`}
        />

        <div className={`flex items-center justify-between gap-2 px-2 pb-2 ${isHome ? 'pt-0' : ''}`}>
          <div className="flex items-center gap-1">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              disabled={disabled}
              onChange={onPickFiles}
            />
            <button
              type="button"
              disabled={disabled || files.length >= fileLimit}
              onClick={() => fileInputRef.current?.click()}
              title={t('chat.attachFiles')}
              aria-label={t('chat.attachFiles')}
              className="p-2 rounded-lg text-ash hover:text-ink hover:bg-mist-soft disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Paperclip className="w-5 h-5" />
            </button>
            <span className="hidden sm:inline text-xs text-ash">
              {t('chat.attachmentHint', { count: fileLimit, size: Math.round(byteLimit / (1024 * 1024)) })}
            </span>
          </div>

          {!isHome && (
            <button
              type="button"
              onClick={onSubmit}
              disabled={submitDisabled || disabled || loading}
              title={t(submitMode === 'interrupt' ? 'chat.interrupt' : 'chat.send')}
              aria-label={t(submitMode === 'interrupt' ? 'chat.interrupt' : 'chat.send')}
              className={`${submitClass} disabled:cursor-not-allowed disabled:text-ash w-10 h-10 rounded-xl transition-colors flex items-center justify-center flex-shrink-0`}
            >
              {loading ? <Loader className="w-4 h-4 animate-spin" /> : <SubmitIcon className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {footer}
    </div>
  )
}
