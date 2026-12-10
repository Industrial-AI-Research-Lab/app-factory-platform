/**
 * UserMessage Component
 *
 * Renders a user message in the chat interface.
 */

import { User, RotateCcw } from 'lucide-react'
import { parseTimestamp } from '../../utils_time'
import { openPresignedDownload } from '../../utils_api'
import { notify } from '../../utils_notify'
import { userMessageAttachmentEntries } from '../../utils/attachmentFiles'
import AttachmentFileChip from './AttachmentFileChip'
import { maskBrand } from '../../utils/brand'
import { usePreferences } from '../../preferences/PreferencesProvider'
import { useTranslation } from '../../localization/useTranslation'

export default function UserMessage({ message, onRevert }) {
  const t = useTranslation()
  const { resolvedLocale } = usePreferences()
  const parsed = parseTimestamp(message.created_at)
  const timestamp = parsed ? parsed.toLocaleTimeString(resolvedLocale) : null
  const attachmentEntries = userMessageAttachmentEntries(message.attachments)

  const downloadWithAuth = async (downloadUrl) => {
    if (!downloadUrl) return
    try {
      await openPresignedDownload(downloadUrl)
    } catch (err) {
      console.error('Download failed:', err)
      notify({ title: t('chat.downloadFailed'), message: String(err).slice(0, 300), variant: 'error', ttl: 6000 })
    }
  }

  return (
    <div className="flex gap-3">
      <div className="flex-shrink-0 w-8 h-8 rounded-full bg-mist flex items-center justify-center">
        <User className="w-4 h-4 text-graphite" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-sm font-medium text-info">{t('chat.you')}</span>
          {timestamp && (
            <span className="text-xs text-ash">{timestamp}</span>
          )}
          {message.data?.edited && (
            <span className="text-xs text-warning">{t('chat.edited')}</span>
          )}
        </div>
        {message.content ? (
          <div className="text-ink whitespace-pre-wrap break-words">
            {maskBrand(message.content)}
          </div>
        ) : null}
        {attachmentEntries.length > 0 && (
          <div className={`flex flex-wrap gap-2 ${message.content ? 'mt-3' : ''}`}>
            {attachmentEntries.map((att) => (
              <AttachmentFileChip
                key={att.key}
                label={att.label}
                sizeBytes={att.sizeBytes}
                mime={att.mime}
                onClick={() => downloadWithAuth(att.downloadUrl)}
              />
            ))}
          </div>
        )}
        {onRevert && message.sequence > 1 && (
          <button
            onClick={() => onRevert(message)}
            className="mt-2 text-xs text-ash hover:text-ink flex items-center gap-1 transition-colors"
            title={t('chat.revertToMessage')}
          >
            <RotateCcw className="w-3 h-3" />
            {t('chat.revertHere')}
          </button>
        )}
      </div>
    </div>
  )
}
