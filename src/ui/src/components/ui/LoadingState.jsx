import { Loader2 } from 'lucide-react'
import { useTranslation } from '../../localization/useTranslation'

export default function LoadingState({ label, className = '', ...props }) {
  const t = useTranslation()
  return (
    <div
      role="status"
      aria-live="polite"
      className={['flex items-center justify-center gap-2 px-6 py-12 text-sm text-ash', className].filter(Boolean).join(' ')}
      {...props}
    >
      <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
      <span>{label === undefined ? t('projectsUi.shared.loading') : label}</span>
    </div>
  )
}
