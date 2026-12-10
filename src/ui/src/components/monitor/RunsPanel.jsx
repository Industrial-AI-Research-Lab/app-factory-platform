import { useTranslation } from '../../localization/useTranslation'
import { useErrorMessage } from '../../localization/useErrorMessage'
import { apiRepairDetail } from '../../localization/apiError'
import { useState } from 'react'
import { apiJson } from '../../utils_api'
import { notify } from '../../utils_notify'
import RunTraceNavigation from './RunTraceNavigation'

export function currentRunIdOf(activeRunId, runs) {
  return activeRunId || runs.find((run) => run.active)?.run_id
}

/** Stay visible when the active id is still absent from knownRuns so its loading row can show; hide while the list request is in flight so a single-run page does not flash the panel. */
export function isRunsPanelHidden(knownRuns, currentRunId, runsLoading = false) {
  if (runsLoading) return true
  if (currentRunId && !knownRuns.some((run) => run.run_id === currentRunId)) return false
  return knownRuns.length <= 1
}

/** Same knownRuns set as the panel hide decision — never the raw list response alone. */
export function traceUrlWhenRunsPanelHidden(knownRuns, currentRunId, runsLoading = false) {
  if (!isRunsPanelHidden(knownRuns, currentRunId, runsLoading)) return null
  return knownRuns.find((run) => run.run_id === currentRunId)?.trace_url || null
}

function shortRunId(runId) {
  if (!runId || typeof runId !== 'string') return '—'
  return runId.length <= 8 ? runId : runId.slice(0, 8)
}

function runPhaseStatus(run, t) {
  const unknown = t('projectsUi.shared.unknown')
  const phase = run?.workflow_phase || unknown
  const status = run?.run_status
  return t('projectsUi.runsPanel.phaseStatus', {
    phase,
    status: status ? t(`projects.status.${status}`, { defaultValue: status }) : unknown,
  })
}

export default function RunsPanel({
  projectId,
  activeRunId,
  runs,
  setRuns,
  setProject,
  showRunsPanel,
  setShowRunsPanel,
  setConfirmState,
  knownRuns,
  resetNavigation,
  missingRunId,
  loadFailed,
  retry,
  runsLoading = false,
}) {
  const t = useTranslation()
  const errorMessage = useErrorMessage()
  const [actionError, setActionError] = useState(null)
  const currentRunId = currentRunIdOf(activeRunId, runs)
  if (isRunsPanelHidden(knownRuns, currentRunId, runsLoading)) return null

  const activeRun = knownRuns.find((run) => run.run_id === currentRunId)

  const refreshAfterMutation = async () => {
    const data = await apiJson('/projects/' + projectId + '/runs')
    setRuns(data.runs || [])
    setProject(await apiJson('/projects/' + projectId))
    resetNavigation()
  }

  const activateRun = async (run) => {
    if (run.run_id === currentRunId) return
    setActionError(null)
    try {
      await apiJson('/projects/' + projectId + '/runs/' + encodeURIComponent(run.run_id) + '/activate', { method: 'POST' })
      await refreshAfterMutation()
    } catch (err) {
      setActionError(err)
    }
  }

  const deleteRun = async (run) => {
    setActionError(null)
    try {
      await apiJson('/projects/' + projectId + '/runs/' + encodeURIComponent(run.run_id) + '/delete', { method: 'POST' })
      await refreshAfterMutation()
    } catch (err) {
      const reason = apiRepairDetail(err, 409)
      notify({
        titleKey: 'projectsUi.runsPanel.deleteFailed',
        message: reason,
        error: reason ? undefined : err,
        variant: 'error',
        ttl: 6000,
      })
    }
  }

  const activationReason = actionError && apiRepairDetail(actionError, 409)
  const missingBanner = missingRunId && (
    <div className="mb-3 flex min-w-0 flex-wrap gap-2 text-xs" role="status">
      <span className={loadFailed ? 'break-all text-warning' : 'break-all text-graphite'}>
        {t(loadFailed ? 'projectsUi.runsPanel.missingRun' : 'projectsUi.runsPanel.loadRun', { id: missingRunId })}
      </span>
      {loadFailed && (
        <button type="button" onClick={retry} className="text-info underline underline-offset-2">
          {t('projectsUi.runsPanel.retry')}
        </button>
      )}
    </div>
  )

  if (!showRunsPanel) {
    return (
      <div className="mb-4">
        {missingBanner}
        <button
          type="button"
          onClick={() => setShowRunsPanel(true)}
          className="flex w-full items-center justify-between gap-3 rounded-lg border border-hairline bg-paper px-3 py-2 text-left text-xs text-ink transition-colors hover:bg-mist-soft"
          aria-expanded="false"
          aria-label={t('projectsUi.runsPanel.expandRunsList')}
        >
          <span className="min-w-0 truncate">
            {t('projectsUi.runsPanel.run')}{' '}{shortRunId(activeRun?.run_id || currentRunId)}
            {' · '}
            {runPhaseStatus(activeRun, t)}
            {' · '}
            {t('projectsUi.runsPanel.count', { count: knownRuns.length })}
          </span>
          <span className="shrink-0 text-ash" aria-hidden="true">{t('projectsUi.generatedFilesCard.show')}</span>
        </button>
      </div>
    )
  }

  return (
    <div className="mb-4 rounded-lg border border-hairline bg-paper p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-ink">{t('projectsUi.runsPanel.title', { count: knownRuns.length })}</h3>
        <button
          type="button"
          onClick={() => setShowRunsPanel(false)}
          className="text-xs text-ash transition-colors hover:text-ink"
        >
          {t('common.hide')}
        </button>
      </div>
      {actionError && (
        <div role="alert" className="mb-3 break-words text-sm text-danger">
          <p>{errorMessage(actionError, 'projectsUi.runsPanel.activateFailed')}</p>
          {activationReason && <p>{activationReason}</p>}
        </div>
      )}
      {missingBanner}
      <div className="space-y-2">
        {knownRuns.map((run) => {
          const isActive = run.run_id === currentRunId
          return (
            <div
              key={run.run_id}
              id={'run-' + run.run_id}
              role="group"
              aria-label={t('projectsUi.runsPanel.runLabel', { id: run.run_id })}
              tabIndex={-1}
              className={'rounded border p-3 transition-colors focus:outline-none focus:ring-2 focus:ring-ink ' +
                (isActive
                  ? 'border-info-line bg-info-soft text-info'
                  : 'border-hairline bg-mist-soft text-graphite hover:bg-mist-soft')}
            >
              <div className="flex cursor-pointer items-start justify-between gap-3" onClick={() => activateRun(run)}>
                <div className="min-w-0 flex-1">
                  <div className="break-all font-mono text-xs">{run.run_id}</div>
                  <div className="mt-1 text-xs text-ash">
                    {runPhaseStatus(run, t)}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {isActive && <span className="text-xs font-semibold">{t('projectsUi.runsPanel.active')}</span>}
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation()
                      setConfirmState({
                        open: true,
                        title: t('projectsUi.runsPanel.deleteRun'),
                        message: t('projectsUi.runsPanel.deleteConfirm'),
                        confirmLabel: t('projectsUi.runsPanel.delete'),
                        variant: 'danger',
                        onConfirm: async () => {
                          setConfirmState((state) => ({ ...state, open: false }))
                          await deleteRun(run)
                        },
                      })
                    }}
                    className="rounded border border-danger-line bg-danger-soft px-2 py-1 text-xs text-danger hover:bg-danger-soft"
                  >
                    {t('projectsUi.runsPanel.delete')}
                  </button>
                </div>
              </div>
              <div className="mt-2">
                <RunTraceNavigation projectId={projectId} run={run} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
