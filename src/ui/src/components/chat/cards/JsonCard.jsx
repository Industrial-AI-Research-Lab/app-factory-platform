import { useTranslation } from '../../../localization/useTranslation'
import { Braces } from 'lucide-react'
import { truncatePreviewText } from './previewUtils'
import { maskBrandJson } from '../../../utils/brand'

export default function JsonCard({ data }) {
  const t = useTranslation()
  const preview = truncatePreviewText(maskBrandJson(data))

  return (
    <div className="rounded-xl border border-hairline bg-paper p-4">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-ink">{t('projectsUi.jsonCard.structuredJson')}</div>
          <div className="text-xs text-ash">
            {t('projectsUi.jsonCard.parsedSuccessfullyButNoSpecializedCardMatchedThisPayload')}
          </div>
        </div>
        <Braces className="h-4 w-4 flex-shrink-0 text-ash" />
      </div>

      <pre className="max-h-96 overflow-auto rounded-lg border border-hairline bg-canvas p-3 text-xs text-graphite">
        {preview.text}
      </pre>
      {preview.isTruncated && (
        <p className="mt-2 text-xs text-ash">
          {t('projectsUi.assistantMessage.previewTruncatedTo20000Characters')}
        </p>
      )}
    </div>
  )
}
