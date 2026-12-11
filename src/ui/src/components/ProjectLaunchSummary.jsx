import { Link } from 'react-router-dom'
import { ExternalLink, User } from 'lucide-react'
import { useTranslation } from '../localization/useTranslation'
import { usePreferences } from '../preferences/PreferencesProvider'
import { useModelAvailability } from '../hooks/useModelAvailability'
import {
  approvalLabel,
  authorLabel,
  ranLabel,
  restartedFrom,
  runConfigOrModel,
  startedLabel,
  workflowItem,
} from '../utils/projectLaunch'

const LINK_CLASS =
  'rounded-sm text-info underline-offset-2 hover:underline'

// Each separator travels with the item after it, so a wrapped line never ends in a dot.
function SummaryLine({ className, items }) {
  const [first, ...rest] = items.filter(Boolean)
  return (
    <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ash ${className}`}>
      {first}
      {rest.map((item) => (
        <span key={item.key} className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="text-ash">·</span>
          {item}
        </span>
      ))}
    </div>
  )
}

function Labeled({ label, children }) {
  return (
    <span>
      {label}: <span className="text-graphite">{children}</span>
    </span>
  )
}

function runFacts(project, options) {
  const started = startedLabel(project, options)
  const ran = ranLabel(project, options?.t)
  return [
    <span key="author" className="inline-flex items-center gap-1 text-graphite">
      <User className="h-3 w-3 text-ash" aria-hidden="true" />
      <span className="sr-only">{options?.t?.('projects.launch.author') ?? 'Launched by'}{' '}</span>
      {authorLabel(project)}
    </span>,
    started && <span key="started">{started}</span>,
    ran && <span key="ran">{ran}</span>,
  ]
}

export function ProjectRunFacts({ project, className = '' }) {
  return <SummaryLine className={className} items={runFacts(project)} />
}

export default function ProjectLaunchSummary({ project, viewer, traceUrl, className = '' }) {
  const t = useTranslation()
  const { resolvedLocale } = usePreferences()
  const unavailable = useModelAvailability(project?.model_id, project?.tenant_id, !project?.run_config_id)
  if (!project) return null
  const workflow = workflowItem(project, viewer, t)
  const launchedWith = runConfigOrModel(project, t, unavailable)
  const approval = approvalLabel(project.approval_mode, t)
  const source = restartedFrom(project)

  return (
    <SummaryLine
      className={className}
      items={[
        ...runFacts(project, { locale: resolvedLocale, t }),
        workflow && (
          <Labeled key="workflow" label={t('projects.workflow')}>
            {workflow.href ? (
              <a href={workflow.href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
                {workflow.name}
              </a>
            ) : (
              workflow.name
            )}
          </Labeled>
        ),
        launchedWith && (
          <Labeled key="launched-with" label={launchedWith.label}>
            {launchedWith.value}
          </Labeled>
        ),
        approval && <span key="approval">{approval}</span>,
        source && (
          <Link key="source" to={source.href} className={LINK_CLASS}>
            {t('projects.launch.restartedFrom', { title: source.title })}
          </Link>
        ),
        traceUrl && (
          <a
            key="trace"
            href={traceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center gap-1 ${LINK_CLASS}`}
          >
            {t('projects.launch.openInJaeger')}
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        ),
      ]}
    />
  )
}
