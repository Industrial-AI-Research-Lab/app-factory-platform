import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { useEffect, useRef, useState } from 'react'
import { ExternalLink, X } from 'lucide-react'

import { apiFetch } from '../../utils_api'
import { maskBrand } from '../../utils/brand'
import { fetchRunDetail } from './useRunNavigation'

export async function fetchSourceCheckpoint(projectId, runId, pointId, request = apiFetch) {
  const response = await request('/projects/' + projectId + '/runs/' + encodeURIComponent(runId) + '/points?limit=1000')
  if (!response.ok) throw new Error('Checkpoint request failed (' + response.status + ')')
  const data = await response.json()
  return data.points?.find((point) => point.point_id === pointId) || null
}

export default function RunSourcePanel({ projectId, source, id, onClose }) {
  const t = useTranslation()
  const { formatDate } = useLocaleFormat()
  const headingRef = useRef(null)
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const { id: runId, pointId, restored } = source

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
    headingRef.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading' })
    fetchRunDetail(projectId, runId).then(async (run) => {
      if (cancelled) return
      setState({ status: 'loaded', run, checkpointLoading: Boolean(pointId) })
      if (!pointId) return
      try {
        const point = await fetchSourceCheckpoint(projectId, runId, pointId)
        if (!cancelled) setState({ status: 'loaded', run, point })
      } catch {
        if (!cancelled) setState({ status: 'loaded', run, checkpointFailed: true })
      }
    }).catch(() => {
      if (!cancelled) setState({ status: 'error' })
    })
    return () => { cancelled = true }
  }, [projectId, runId, pointId, attempt])

  const traceUrl = state.run?.trace_url
  const hasTrace = typeof traceUrl === 'string' && traceUrl.trim()
  const retry = () => setAttempt((value) => value + 1)

  return (
    <section
      id={id}
      aria-label={t('projectsUi.runSourcePanel.sourceRun')}
      className="mt-3 min-w-0 border-t border-hairline pt-4 text-sm text-ink"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <h4 ref={headingRef} tabIndex={-1} className="rounded font-semibold focus:outline-none focus:ring-2 focus:ring-ink">
          {t('projectsUi.runSourcePanel.sourceRun')}
        </h4>
        <button type="button" onClick={onClose} aria-label={t('projectsUi.runSourcePanel.closeSource')} className="rounded p-1 text-graphite hover:text-ink focus:outline-none focus:ring-2 focus:ring-ink">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-2 max-w-prose text-graphite">
        {restored
          ? t('projectsUi.runSourcePanel.thisRunWasCreatedByRestoringACheckpointFromThe')
          : t('projectsUi.runSourcePanel.thisRunWasForkedFromTheSourceBelow')}
        {' '}{t('projectsUi.runSourcePanel.viewingTheSourceKeepsYourActiveRunAndChatUnchanged')}
      </p>
      <p className="mt-3 break-all font-mono text-xs">{runId}</p>
      <div role="status" className="mt-2 space-y-2">
        {state.status === 'loading' && <p>{t('projectsUi.runSourcePanel.loadingSourceRun')}</p>}
        {state.status === 'error' && (
          <p className="text-warning">{t('projectsUi.runSourcePanel.couldNotLoadTheSourceRunItMayHaveBeen')}</p>
        )}
        {state.run && (
          <>
            <p>{t('projectsUi.runSourcePanel.phase')}{' '}{state.run.workflow_phase || t('projectsUi.overviewTab.unknown')}{' '}{t('projectsUi.runSourcePanel.status')}{' '}{state.run.run_status || t('projectsUi.overviewTab.unknown')}</p>
            {hasTrace ? (
              <a href={traceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-info underline underline-offset-2 hover:decoration-2">
                {t('projectsUi.runSourcePanel.openSourceInJaeger')}{' '}<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            ) : <p className="text-graphite">{t('projectsUi.runSourcePanel.noTraceLinkIsAvailableForThisSourceRun')}</p>}
          </>
        )}
        {restored && (
          <div className="pt-2">
            <h5 className="font-medium">{t('projectsUi.runSourcePanel.restoredCheckpoint')}</h5>
            <p className="mt-1 break-all font-mono text-xs">{pointId || t('projectsUi.runSourcePanel.checkpointIdWasNotRecorded')}</p>
            {state.checkpointLoading && <p className="mt-1">{t('projectsUi.runSourcePanel.loadingCheckpointDetails')}</p>}
            {state.point?.label && <p className="mt-1 break-words">{maskBrand(state.point.label)}</p>}
            {state.point?.time && <p className="mt-1 break-all text-xs">{t('projectsUi.runSourcePanel.saved')}{' '}{formatDate(state.point.time)}</p>}
            {state.checkpointFailed && (
              <p className="mt-1 text-warning">{t('projectsUi.runSourcePanel.couldNotLoadCheckpointDetailsTryAgain')}</p>
            )}
            {pointId && state.status === 'loaded' && !state.checkpointLoading && !state.checkpointFailed && !state.point && (
              <p className="mt-1 text-graphite">{t('projectsUi.runSourcePanel.checkpointDetailsAreUnavailableTheIdAboveIsTheRecorded')}</p>
            )}
          </div>
        )}
      </div>
      {(state.status === 'error' || state.checkpointFailed) && (
        <button type="button" onClick={retry} className="mt-2 text-info underline underline-offset-2 focus:outline-none focus:ring-2 focus:ring-ink">
          {t('projectsUi.runSourcePanel.retrySource')}
        </button>
      )}
    </section>
  )
}
