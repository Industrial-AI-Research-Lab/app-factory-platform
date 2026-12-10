import { Link, useLocation } from 'react-router-dom'
import { AlertTriangle, Home } from 'lucide-react'
import { useTranslation } from '../localization/useTranslation'

export default function NotFound() {
  const t = useTranslation()
  const location = useLocation()
  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center px-4">
      <div className="bg-paper border border-hairline rounded-xl p-8 text-center max-w-md w-full">
        <div className="flex justify-center mb-4">
          <div className="p-3 bg-warning-soft rounded-full">
            <AlertTriangle className="w-8 h-8 text-warning" />
          </div>
        </div>
        <h1 className="text-2xl font-bold text-ink mb-2">{t('projectsUi.notFound.title')}</h1>
        <p className="text-ash text-sm mb-6">
          {t('projectsUi.notFound.detail', { path: location.pathname })}
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-4 py-2 bg-action hover:bg-action-hover text-action-fg text-sm font-medium rounded transition-colors"
        >
          <Home className="w-4 h-4" /> {t('projectsUi.notFound.home')}
        </Link>
      </div>
    </div>
  )
}
