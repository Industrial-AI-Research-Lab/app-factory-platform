import { useTranslation } from '../../localization/useTranslation'
import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { apiFetch } from '../../utils_api'
import { maskBrand } from '../../utils/brand'

export default function PlanReviewControls({ data, projectId, approvalId, onRefined }) {
  const t = useTranslation()
  const tasks = flattenPlanTasks(data?.context_snapshot?.plan?.tasks || data?.plan?.tasks || [])
  const [removeTaskIds, setRemoveTaskIds] = useState([])
  const [feedbackText, setFeedbackText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const toggleTask = (taskId) => {
    setRemoveTaskIds(prev => (
      prev.includes(taskId)
        ? prev.filter(id => id !== taskId)
        : [...prev, taskId]
    ))
  }

  const handleRequestChanges = async () => {
    if (submitting || (!feedbackText.trim() && removeTaskIds.length === 0)) return
    setSubmitting(true)
    setError('')
    const selectedTasks = tasks.filter(task => removeTaskIds.includes(task.id))
    const selectedText = selectedTasks.length
      ? selectedTasks.map(task => `- ${task.id}: ${task.description}`).join('\n')
      : '- none selected'
    const feedback = [
      'Plan review feedback:',
      `Tasks to remove:\n${selectedText}`,
      feedbackText.trim() ? `Requested changes:\n${feedbackText.trim()}` : '',
    ].filter(Boolean).join('\n\n')

    try {
      const resp = await apiFetch(`/projects/${projectId}/refine/plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approval_id: approvalId,
          expected_data: data,
          feedback,
          interaction_response: {
            interaction_type: 'plan_review',
            decision: 'revise',
            remove_task_ids: removeTaskIds,
            feedback_text: feedbackText.trim(),
          },
        }),
      })
      if (!resp.ok) {
        const text = await resp.text()
        setError(`${resp.status}: ${text}`.slice(0, 300))
        if (onRefined) await onRefined()
        return
      }
      setRemoveTaskIds([])
      setFeedbackText('')
      if (onRefined) onRefined()
    } catch (e) {
      setError(String(e))
      if (onRefined) await onRefined()
    } finally {
      setSubmitting(false)
    }
  }

  if (!tasks.length) return null

  return (
    <div className="mb-4 rounded-lg border border-hairline bg-canvas p-4">
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-2">
          {tasks.map(task => (
            <label
              key={task.id}
              className="flex items-start gap-3 rounded-md border border-hairline bg-paper px-3 py-2 text-sm text-ink"
            >
              <input
                type="checkbox"
                checked={removeTaskIds.includes(task.id)}
                onChange={() => toggleTask(task.id)}
                className="mt-1 h-4 w-4 rounded border-hairline bg-paper text-info focus:ring-ink"
              />
              <span className="min-w-0 flex-1">
                <span className="mr-2 font-mono text-xs text-ash">{task.id}</span>
                <span className="break-words">{maskBrand(task.description)}</span>
              </span>
            </label>
          ))}
        </div>
        <textarea
          value={feedbackText}
          onChange={(e) => setFeedbackText(e.target.value)}
          rows={3}
          className="w-full rounded-md border border-control-line bg-paper px-3 py-2 text-sm text-ink"
          placeholder={t('projectsUi.planReviewControls.requestedChanges')}
        />
        {error && (
          <div className="rounded-md border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger">
            {maskBrand(error)}
          </div>
        )}
        <button
          type="button"
          onClick={handleRequestChanges}
          disabled={submitting || (!feedbackText.trim() && removeTaskIds.length === 0)}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-action px-4 py-2 text-sm font-medium text-action-fg transition-colors hover:bg-action-hover disabled:cursor-not-allowed disabled:bg-mist disabled:text-ash"
        >
          <RotateCcw className="h-4 w-4" />
          {submitting ? t('projectsUi.planReviewControls.submitting') : t('projectsUi.planReviewControls.requestChanges')}
        </button>
      </div>
    </div>
  )
}

function flattenPlanTasks(tasks, prefix = '') {
  const flat = []
  for (let index = 0; index < tasks.length; index += 1) {
    const rawTask = tasks[index]
    const task = typeof rawTask === 'string' ? { description: rawTask } : (rawTask || {})
    const id = String(task.task_id || task.id || `${prefix}${index + 1}`)
    flat.push({
      id,
      description: task.description || task.name || 'Unnamed task',
    })
    if (Array.isArray(task.subtasks) && task.subtasks.length > 0) {
      flat.push(...flattenPlanTasks(task.subtasks, `${id}.`))
    }
  }
  return flat
}
