import { useTranslation } from '../../../localization/useTranslation'
import { ListChecks } from 'lucide-react'
import { truncatePreviewText } from './previewUtils'
import { maskBrand } from '../../../utils/brand'

function normalizeTask(task, index) {
  if (typeof task === 'string') {
    return {
      id: `task-${index + 1}`,
      description: task,
      dependencies: [],
    }
  }

  return {
    id: task?.task_id || `task-${index + 1}`,
    description: task?.description || task?.name || `Task ${index + 1}`,
    dependencies: Array.isArray(task?.dependencies) ? task.dependencies : [],
  }
}

function previewText(value) {
  return maskBrand(truncatePreviewText(value).text)
}

export default function PlanningCard({ data }) {
  const t = useTranslation()
  const payload = data?.plan && typeof data.plan === 'object' ? data.plan : data
  const tasks = Array.isArray(payload?.tasks) ? payload.tasks : []
  const phases = Array.isArray(payload?.phases)
    ? payload.phases
    : payload?.phases && typeof payload.phases === 'object'
      ? Object.entries(payload.phases).map(([name, details]) => ({ name, details }))
      : []

  return (
    <div className="rounded-xl border border-hairline bg-canvas p-4 space-y-4">
      <div className="flex items-center gap-2">
        <ListChecks className="w-4 h-4 text-info" />
        <h3 className="text-sm font-semibold text-ink">{t('projects.phases.planning')}</h3>
      </div>

      {tasks.length > 0 ? (
        <div className="space-y-2">
          {tasks.map((task, index) => {
            const normalized = normalizeTask(task, index)
            return (
              <div key={normalized.id} className="rounded-lg border border-hairline bg-paper p-3">
                <p className="text-xs text-ash">{previewText(normalized.id)}</p>
                <p className="text-sm text-ink mt-1">{previewText(normalized.description)}</p>
                {normalized.dependencies.length > 0 && (
                  <p className="text-xs text-ash mt-2">
                    {t('projectsUi.planDisplay.dependsOn')}{' '}{previewText(normalized.dependencies.join(', '))}
                  </p>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <p className="text-xs text-ash">{t('projectsUi.planningCard.noTasksInThisPlanningPayload')}</p>
      )}

      {phases.length > 0 && (
        <div className="rounded-lg border border-hairline bg-paper p-3">
          <h4 className="text-xs font-semibold text-ink mb-2">{t('projectsUi.planningCard.phases')}</h4>
          <ul className="space-y-1">
            {phases.map((phase, index) => (
              <li key={`${phase.name || 'phase'}-${index}`} className="text-xs text-graphite">
                {previewText(phase.name || `Phase ${index + 1}`)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
