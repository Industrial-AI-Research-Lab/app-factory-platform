import { useTranslation } from '../../localization/useTranslation'
import { Link } from 'react-router-dom'
import { workflowProjectsHref } from '../../utils/projectListQuery'

const LINK_CLASS = 'underline underline-offset-2'

export default function WorkflowProjectsLink({ workflowId, counts }) {
  const t = useTranslation()
  if (!workflowId || !counts) return null
  if (counts.all === 0) return <span> {t('workflowUi.picker.noProjects')}</span>
  return (
    <span>
      {' · '}
      <Link to={workflowProjectsHref(workflowId)} className={`${LINK_CLASS} text-graphite hover:text-ink`}>
        {t('workflowUi.picker.projectCount', { count: counts.all })}
      </Link>
      {counts.unfinished > 0 && (
        <>
          {', '}
          <Link
            to={workflowProjectsHref(workflowId, 'unfinished')}
            className={`${LINK_CLASS} text-warning hover:decoration-2`}
            title={t('workflowUi.picker.unfinishedHelp')}
          >
            {t('workflowUi.picker.unfinishedCount', { count: counts.unfinished })}
          </Link>
        </>
      )}
    </span>
  )
}
