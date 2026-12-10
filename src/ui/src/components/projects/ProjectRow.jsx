import { Link } from 'react-router-dom'
import { Ban, CheckCircle, Clock, ExternalLink, Square, XCircle } from 'lucide-react'
import { maskBrand } from '../../utils/brand'
import { isFinishedStatus } from '../../utils/projectLaunch'
import { ProjectRunFacts } from '../ProjectLaunchSummary'
import { useTranslation } from '../../localization/useTranslation'

const STATUS_ICONS = {
  completed: { icon: CheckCircle, className: 'text-success' },
  failed: { icon: XCircle, className: 'text-danger' },
  cancelled: { icon: Ban, className: 'text-ash' },
}
const UNFINISHED_ICON = { icon: Clock, className: 'text-ash' }

function StatusIcon({ status }) {
  const { icon: Icon, className } = STATUS_ICONS[String(status || '').toLowerCase()] || UNFINISHED_ICON
  return <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${className}`} aria-hidden />
}

const trim = (s, n = 80) => {
  if (!s) return ''
  return s.length > n ? s.slice(0, n) + '…' : s
}

export default function ProjectRow({ project, selected, onToggleSelect, onClose, closing, restartButton }) {
  const t = useTranslation()
  const title = project.title || t('projectsUi.projects.untitled')
  const finished = isFinishedStatus(project.status)
  const status = String(project.status || '').toLowerCase()
  return (
    <div
      className={`p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 ${
        selected ? 'bg-mist-soft' : ''
      }`}
    >
      <div className="flex items-start gap-3 min-w-0">
        {finished ? (
          <span className="w-4 h-4 shrink-0" aria-hidden />
        ) : (
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect(project.project_id)}
            aria-label={t('projectsUi.projects.select', { name: maskBrand(title) })}
            className="mt-0.5 w-4 h-4 shrink-0 accent-ink cursor-pointer"
          />
        )}
        <StatusIcon status={project.status} />
        <div className="min-w-0">
          <div className="text-ink text-sm font-semibold">
            {maskBrand(title)}
          </div>
          <div className="text-ash text-xs font-mono mt-0.5">
            {project.project_id}
          </div>
          <div className="text-ash text-sm mt-1">
            {maskBrand(trim(project.user_prompt))}
          </div>
          <ProjectRunFacts project={project} className="mt-1" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-14 sm:pl-0 sm:shrink-0">
        <span className="text-xs text-ash mr-2">{t(`projects.status.${status}`, { defaultValue: status ? status.replace(/_/g, ' ') : t('projectsUi.shared.unknown') })}</span>
        {!finished && (
          <button
            type="button"
            onClick={() => onClose(project)}
            disabled={closing}
            title={t('projectsUi.projects.stopTitle')}
            className="inline-flex items-center gap-1 px-3 py-1 text-xs rounded bg-paper border border-hairline text-danger hover:bg-danger-soft hover:text-danger/80 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Square className="w-3.5 h-3.5" /> {t('projectsUi.shared.close')}
          </button>
        )}
        {restartButton}
        <Link
          to={`/monitor/${project.project_id}`}
          className="inline-flex items-center gap-1 px-3 py-1 text-xs bg-paper border border-hairline hover:bg-mist-soft text-ink rounded"
        >
          <ExternalLink className="w-4 h-4" /> {t('projectsUi.shared.open')}
        </Link>
      </div>
    </div>
  )
}
