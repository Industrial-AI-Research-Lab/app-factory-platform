import { AlertCircle } from 'lucide-react'
import { useTranslation } from '../localization/useTranslation'
import { maskBrand } from '../utils/brand'

export default function AuthError({ message, detail }) {
  const t = useTranslation()
  return (
    <div role="alert" className="mb-4 rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger">
      <p className="flex items-start gap-2">
        <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {message}
      </p>
      {detail && (
        <details className="mt-2">
          <summary className="cursor-pointer font-medium">{t('common.technicalDetails')}</summary>
          <p className="mt-1 break-words">{maskBrand(detail)}</p>
        </details>
      )}
    </div>
  )
}
