import { useTranslation } from '../localization/useTranslation'
import { useErrorMessage } from '../localization/useErrorMessage'
import { useMemo, useState } from 'react'
import { CheckCircle, XCircle, Loader, Clock, User, FileDiff, ChevronDown, ChevronRight, RotateCcw } from 'lucide-react'
import { apiFetch, readApiError } from '../utils_api'
import { notify } from '../utils_notify'
import { buildPlanTaskStatuses } from '../utils/planTaskStatusUtils'
import { maskBrand } from '../utils/brand'
import { revertFilesNotice, taskChangesUnavailableReason } from '../utils/sandboxFiles'

export default function TaskStatusList({ project, projectId, events = [] }) {
  const t = useTranslation()
  const errorMessage = useErrorMessage()
  const tasks = useMemo(
    () => buildPlanTaskStatuses(project?.plan?.tasks || [], events, { projectStatus: project?.status }),
    [project?.plan?.tasks, project?.status, events],
  )

  const [expanded, setExpanded] = useState(() => new Set())
  const [diffs, setDiffs] = useState({})
  const [loading, setLoading] = useState({})

  const toggle = async (id) => {
    const next = new Set(expanded)
    if (next.has(id)) {
      next.delete(id)
      setExpanded(next)
      return
    }
    next.add(id)
    setExpanded(next)
    // Fetch diff if not already loaded
    if (!diffs[id]?.files) {
      setLoading((l) => ({ ...l, [id]: true }))
      try {
        const res = await apiFetch(`/projects/${projectId || project?.project_id}/tasks/${id}/diff`)
        const data = await res.json().catch(() => null)
        // 404 is a task that never started: it changed nothing, so its changes are not "unavailable".
        const listed = res.ok || res.status === 404
        setDiffs((d) => ({
          ...d,
          [id]: listed
            ? { files: Array.isArray(data?.files) ? data.files : [] }
            : { unavailable: { detail: data?.detail, status: res.status } },
        }))
      } catch {
        setDiffs((d) => ({ ...d, [id]: { unavailable: {} } }))
      } finally {
        setLoading((l) => ({ ...l, [id]: false }))
      }
    }
  }

  const revertTaskStart = async (id) => {
    try {
      const ok = window.confirm(t('projectsUi.taskStatusList.confirmRevert'))
      if (!ok) return
      const resp = await apiFetch(`/projects/${projectId || project?.project_id}/revert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: { type: 'tags', all: ['task', 'task_start', `task_id:${id}`] }, resume: false })
      })
      if (!resp.ok) throw await readApiError(resp)
      const notice = revertFilesNotice(await resp.json().catch(() => null))
      if (notice) notify(notice)
    } catch (e) {
      alert(errorMessage(e, 'projectsUi.taskStatusList.revertFailed'))
    }
  }

  const StatusIcon = ({ status }) => {
    if (status === 'completed') return <CheckCircle className="w-4 h-4 text-success" />
    if (status === 'failed') return <XCircle className="w-4 h-4 text-danger" />
    if (status === 'in_progress') return <Loader className="w-4 h-4 text-info animate-spin" />
    if (status === 'claimed') return <Clock className="w-4 h-4 text-info" />
    if (status === 'skipped') return <Clock className="w-4 h-4 text-warning" />
    return <Clock className="w-4 h-4 text-ash" />
  }

  const StatusBadge = ({ status }) => {
    const map = {
      completed: 'bg-success-soft text-success border-success-line',
      failed: 'bg-danger-soft text-danger border-danger-line',
      in_progress: 'bg-info-soft text-info border-info-line',
      claimed: 'bg-info-soft text-info border-info-line',
      skipped: 'bg-warning-soft text-warning border-warning-line',
      pending: 'bg-mist-soft text-graphite border-hairline',
    }
    const labelMap = {
      completed: 'projects.status.completed',
      failed: 'projects.status.failed',
      in_progress: 'projectsUi.taskStatusList.inProgress',
      claimed: 'projectsUi.taskStatusList.assigned',
      skipped: 'projectsUi.taskStatusList.skipped',
      pending: 'projectsUi.taskStatusList.pending',
    }
    const cls = map[status] || map.pending
    const label = t(labelMap[status] || labelMap.pending)
    return <span className={`px-2 py-0.5 text-xs rounded border ${cls}`}>{label}</span>
  }

  return (
    <div className="bg-paper border border-hairline rounded-lg p-4">
      {tasks.length === 0 ? (
        <div className="text-ash text-sm">{t('projectsUi.taskStatusList.noTasksAvailable')}</div>
      ) : (
        <ul className="divide-y divide-hairline">
          {tasks.map((task) => {
            const isOpen = expanded.has(task.id)
            const isLoading = !!loading[task.id]
            const diff = diffs[task.id]
            const files = diff?.files || []
            return (
              <li key={task.id} className="py-2">
                <div className="flex items-start gap-3">
                  <button
                    className="mt-0.5 text-ash hover:text-ink"
                    onClick={() => toggle(task.id)}
                    title={isOpen ? t('projectsUi.taskStatusList.collapse') : t('projectsUi.taskStatusList.expand')}
                  >
                    {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  </button>
                  <div className="mt-0.5"><StatusIcon status={task.status} /></div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="text-ink text-sm font-medium whitespace-normal break-words">{maskBrand(task.description)}</div>
                      <StatusBadge status={task.status} />
                      {task.type && (
                        <span className="px-1.5 py-0.5 text-xs rounded bg-mist text-graphite border border-hairline">{maskBrand(task.type)}</span>
                      )}
                      <button
                        onClick={() => revertTaskStart(task.id)}
                        className="ml-auto inline-flex items-center gap-1 bg-action hover:bg-action-hover text-action-fg text-xs px-2 py-1 rounded"
                        title={t('projectsUi.taskStatusList.revertToTaskStart')}
                      >
                        <RotateCcw className="w-3 h-3" />{' '}{t('projectsUi.taskStatusList.revertToStart')}
                      </button>
                    </div>
                    {(task.agent_id || task.agent_type || task.agent_display_name) && (
                      <div className="mt-1 text-xs text-ash flex items-center gap-1">
                        <User className="w-3 h-3" />
                        <span>{maskBrand(task.agent_display_name || task.agent_id)}</span>
                        {task.agent_type && <span className="text-ash">({task.agent_type})</span>}
                        {typeof task.attempts === 'number' && task.attempts > 1 && (
                          <span className="ml-2 text-ash">{t('projectsUi.taskStatusList.attemptCount', { count: task.attempts })}</span>
                        )}
                      </div>
                    )}
                    {isOpen && (
                      <div className="mt-2 bg-canvas border border-hairline rounded p-3">
                        <div className="flex items-center gap-2 text-graphite text-xs mb-2">
                          <FileDiff className="w-4 h-4" />{' '}{t('projectsUi.taskStatusList.changedFiles')}
                        </div>
                        {isLoading ? (
                          <div className="text-ash text-xs flex items-center gap-2"><Loader className="w-4 h-4 animate-spin" />{' '}{t('projectsUi.taskStatusList.loading')}</div>
                        ) : diff?.unavailable ? (
                          <div className="text-warning text-xs">{t('projectsUi.taskStatusList.changesUnavailable')}{' '}{taskChangesUnavailableReason(diff.unavailable.detail, diff.unavailable.status, t)}</div>
                        ) : files.length === 0 ? (
                          <div className="text-ash text-xs">{t('projectsUi.taskStatusList.noChangesRecordedForThisTask')}</div>
                        ) : (
                          <ul className="text-xs text-graphite space-y-1">
                            {files.map((f, i) => (
                              <li key={i} className="flex items-center gap-2">
                                <span className={`px-1.5 py-0.5 rounded border text-xs ${
                                  f.status === 'A' ? 'bg-success-soft text-success border-success-line' :
                                  f.status === 'D' ? 'bg-danger-soft text-danger border-danger-line' :
                                  'bg-info-soft text-info border-info-line'
                                }`}>{f.status}</span>
                                <span className="font-mono break-all">{maskBrand(f.path)}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
