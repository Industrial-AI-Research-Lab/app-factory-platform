import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { FileText, Download, Eye, Folder, ChevronDown, ChevronRight } from 'lucide-react'
import { attachmentRowLabel, formatAttachmentBytes } from '../../utils/attachmentFiles'
import { isPreviewable } from '../../utils/filePreview'

const VIEW_BUTTON_CLASS =
  'inline-flex items-center gap-1 bg-action hover:bg-action-hover text-action-fg text-xs px-3 py-1.5 rounded flex-shrink-0'
const TOGGLE_CLASS =
  'inline-flex items-center gap-2 text-left min-w-0 rounded hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ink'

export default function AttachmentSection({
  title,
  emptyFilterText,
  iconClass,
  items,
  filteredItems,
  count,
  open,
  onToggle,
  onPreview,
  onDownload,
}) {
  const t = useTranslation()
  const { locale } = useLocaleFormat()
  if (items.length === 0) return null
  return (
    <div>
      <button type="button" onClick={onToggle} className={`${TOGGLE_CLASS} mb-3`} aria-expanded={open}>
        {open
          ? <ChevronDown className={`w-5 h-5 ${iconClass} flex-shrink-0`} />
          : <ChevronRight className={`w-5 h-5 ${iconClass} flex-shrink-0`} />}
        <Folder className={`w-5 h-5 ${iconClass} flex-shrink-0`} />
        <h3 className="text-lg font-semibold text-ink">
          {title} ({count})
        </h3>
      </button>
      {open && (
        <div className="space-y-2">
          {filteredItems.length === 0 ? (
            <p className="text-sm text-ash px-1">{emptyFilterText}</p>
          ) : filteredItems.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between p-4 bg-paper border border-hairline rounded-lg hover:bg-mist-soft transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <FileText className={`w-5 h-5 ${iconClass} flex-shrink-0`} />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">
                    {attachmentRowLabel(item)}
                  </p>
                  <p className="text-xs text-ash">
                    {formatAttachmentBytes(item.size_bytes, locale)}
                    {item.content_type ? ` · ${item.content_type}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                {isPreviewable(item.filename) && (
                  <button
                    onClick={() => onPreview({
                      filename: item.filename,
                      path: item.path,
                      previewUrl: item.preview_url,
                      downloadUrl: item.download_url,
                    })}
                    className={VIEW_BUTTON_CLASS}
                  >
                    <Eye className="w-4 h-4" />{' '}{t('projectsUi.approvalCardV2.view')}
                  </button>
                )}
                <button
                  onClick={() => onDownload(item)}
                  className="inline-flex items-center gap-1 bg-paper border border-hairline hover:bg-mist text-ink text-xs px-3 py-1.5 rounded flex-shrink-0"
                >
                  <Download className="w-4 h-4" />{' '}{t('projectsUi.filePreview.download')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
