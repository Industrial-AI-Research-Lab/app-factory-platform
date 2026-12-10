import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { RefreshCw, Square } from 'lucide-react'
import { notify } from '../utils_notify'
import ConfirmDialog from '../components/ConfirmDialog'
import RestartButton from '../components/RestartButton.js'
import ProjectFilters from '../components/projects/ProjectFilters'
import ProjectRow from '../components/projects/ProjectRow'
import { maskBrand } from '../utils/brand'
import { isFinishedStatus, projectCountLabel } from '../utils/projectLaunch'
import { closeProjects, readProjectFilters, writeProjectFilters } from '../utils/projectListQuery'
import useProjectList, { closeProject } from '../hooks/useProjectList'
import useWorkflowOptions from '../hooks/useWorkflowOptions'
import { useAuth } from '../hooks/useAuth.jsx'
import { useTranslation } from '../localization/useTranslation'
import { useErrorMessage } from '../localization/useErrorMessage'
import { usePreferences } from '../preferences/PreferencesProvider'
import {
  buildRestartConfirmMessage,
  createRestartConfirm,
  fetchRestartPreview,
} from '../utils/restartProject.js'

function closeOutcome(result, titles, t) {
  const done = result.closed.length
  const count = done + result.failed.length
  if (!result.failed.length) {
    return { title: t('projectsUi.projects.closed', { count: done }), variant: 'success', ttl: 4000 }
  }
  const reasons = result.failed.map((f) => `${maskBrand(titles.get(f.id) || f.id)}: ${f.error}`).join('\n')
  return { title: t('projectsUi.projects.closePartial', { done, total: count }), message: reasons, variant: 'warning', ttl: 9000 }
}

export default function Projects() {
  const { user } = useAuth()
  const t = useTranslation()
  const errorMessage = useErrorMessage()
  const { resolvedLocale } = usePreferences()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = useMemo(() => readProjectFilters(searchParams), [searchParams])
  const { projects, total, nextOffset, counts, loading, loadingMore, error, reload, loadMore } =
    useProjectList(filters)
  const workflowOptions = useWorkflowOptions(user?.role === 'root')
  const [selected, setSelected] = useState(() => new Set())
  const [closing, setClosing] = useState(null)
  const [confirmState, setConfirmState] = useState({ open: false })
  const [restarting, setRestarting] = useState(false)

  const setFilters = useCallback(
    (next) => setSearchParams(writeProjectFilters(next), { replace: next.q !== filters.q }),
    [setSearchParams, filters.q],
  )

  const closable = useMemo(() => projects.filter((p) => !isFinishedStatus(p.status)), [projects])
  useEffect(() => {
    const ids = new Set(closable.map((p) => p.project_id))
    setSelected((prev) => new Set([...prev].filter((id) => ids.has(id))))
  }, [closable])

  const toggleSelected = (projectId) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(projectId)) next.delete(projectId)
      else next.add(projectId)
      return next
    })
  const allSelected = closable.length > 0 && closable.every((p) => selected.has(p.project_id))

  const runClose = async (ids) => {
    setConfirmState((s) => ({ ...s, open: false }))
    const titles = new Map(projects.map((p) => [p.project_id, p.title || t('projectsUi.projects.untitled')]))
    setClosing({ done: 0, count: ids.length })
    const result = await closeProjects(ids, closeProject, {
      onProgress: (done) => setClosing({ done, count: ids.length }),
      describeError: (failure) => errorMessage(failure, 'projectsUi.projects.closeFailed'),
    })
    setClosing(null)
    setSelected(new Set())
    notify(closeOutcome(result, titles, t))
    reload()
  }

  const askToClose = (targets) => {
    const message = t('projectsUi.projects.closeMessage')
    setConfirmState({
      open: true,
      title: t('projectsUi.projects.closeTitle', { count: targets.length }),
      message: targets.length === 1 ? t('projectsUi.projects.closeNamed', {
        name: maskBrand(targets[0].title || t('projectsUi.projects.untitled')),
        message,
      }) : message,
      confirmLabel: t('projectsUi.projects.closeSelected', { count: targets.length }),
      variant: 'danger',
      onConfirm: () => runClose(targets.map((p) => p.project_id)),
    })
  }

  const openRestartDialog = async (project) => {
    try {
      const preview = await fetchRestartPreview(project.project_id)
      setConfirmState({
        open: true,
        title: t('projects.confirm.restartTitle'),
        message: buildRestartConfirmMessage(preview, { locale: resolvedLocale, t }),
        confirmLabel: t('projects.runAgain'),
        cancelLabel: t('common.cancel'),
        variant: 'primary',
        onConfirm: createRestartConfirm({
          navigate,
          sourceProjectId: project.project_id,
          userPrompt: preview.user_prompt,
          setConfirmState,
          setRestarting,
        }),
      })
    } catch (e) {
      notify({ title: t('projectsUi.projects.restartUnavailable'), message: errorMessage(e, 'projectsUi.projects.restartPreviewFailed'), variant: 'error', ttl: 6000 })
    }
  }

  const filtered = Boolean(filters.workflow || filters.q || filters.state !== 'all')
  const emptyMessage = !filtered
    ? t('projectsUi.projects.empty')
    : filters.workflow && filters.state === 'unfinished' && !filters.q
      ? t('projectsUi.projects.noUnfinished')
      : t('projectsUi.projects.noMatches')

  return (
    <div className="min-h-screen bg-canvas">
      <div className="px-8 py-6 border-b border-hairline">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-3xl font-bold text-ink">{t('shell.projects')}</h1>
        </div>
      </div>
      <div className="max-w-7xl mx-auto p-8">
        <div className="mb-6 flex gap-2">
          <Link to="/" className="px-3 py-2 text-sm bg-action hover:bg-action-hover text-action-fg rounded">
            {t('projectsUi.projects.newProject')}
          </Link>
          <button
            onClick={reload}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-paper border border-hairline hover:bg-mist-soft text-ink rounded"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />{' '}{t('projectsUi.projects.refresh')}
          </button>
        </div>

        <ProjectFilters filters={filters} onChange={setFilters} workflowOptions={workflowOptions} counts={counts} />

        <div className="bg-paper rounded-lg overflow-hidden border border-hairline">
          <div className="px-4 py-3 border-b border-hairline flex flex-wrap items-center justify-between gap-3 min-h-[3.25rem]">
            <div className="flex items-center gap-3">
              {closable.length > 0 && (
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(closable.map((p) => p.project_id)))}
                  aria-label={t('projectsUi.projects.selectEveryUnfinishedProjectOnThisPage')}
                  className="w-4 h-4 accent-ink cursor-pointer"
                />
              )}
              {error ? (
                <p className="text-danger text-sm">{errorMessage(error, 'projectsUi.projects.loadFailed')}</p>
              ) : selected.size > 0 ? (
                <p className="text-ink text-sm">{t('projectsUi.projects.selected', { count: selected.size })}</p>
              ) : (
                <p className="text-ash text-sm">
                  {loading && total == null ? t('projectsUi.projects.loadingProjects') : projectCountLabel(projects.length, total, t)}
                </p>
              )}
            </div>
            {closing ? (
              <p className="text-sm text-graphite tabular-nums" role="status">
                {t('projectsUi.projects.closing', { done: closing.done, total: closing.count })}
              </p>
            ) : selected.size > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelected(new Set())}
                  className="px-3 py-1.5 text-xs text-graphite hover:text-ink rounded"
                >
                  {t('projectsUi.projects.clearSelection')}
                </button>
                <button
                  type="button"
                  onClick={() => askToClose(closable.filter((p) => selected.has(p.project_id)))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded bg-danger-fill hover:bg-danger-fill-hover text-danger-fg"
                >
                  <Square className="w-3.5 h-3.5" /> {t('projectsUi.projects.closeSelected', { count: selected.size })}
                </button>
              </div>
            )}
          </div>

          <div className={`divide-y divide-hairline ${loading && projects.length ? 'opacity-60' : ''}`}>
            {loading && !projects.length && [0, 1, 2].map((i) => (
              <div key={i} className="p-4 flex items-start gap-3 animate-pulse" aria-hidden>
                <div className="w-4 h-4 rounded bg-mist" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-1/3 rounded bg-mist" />
                  <div className="h-3 w-1/2 rounded bg-mist-soft" />
                </div>
              </div>
            ))}
            {!loading && !error && projects.length === 0 && (
              <div className="p-6 text-ash text-sm flex flex-wrap items-center gap-x-4 gap-y-2">
                <span>{emptyMessage}</span>
                {filters.workflow && filters.state === 'unfinished' && !filters.q && (
                  <Link
                    to={`/workflow-builder?workflow=${encodeURIComponent(filters.workflow)}`}
                    className="text-info hover:text-info/80 underline underline-offset-2"
                  >
                    {t('projectsUi.projects.backToTheWorkflow')}
                  </Link>
                )}
                {filtered && (
                  <button
                    type="button"
                    onClick={() => setFilters({ workflow: '', state: 'all', q: '' })}
                    className="text-graphite hover:text-ink underline underline-offset-2"
                  >
                    {t('projectsUi.projects.clearFilters')}
                  </button>
                )}
              </div>
            )}
            {projects.map((p) => (
              <ProjectRow
                key={p.project_id}
                project={p}
                selected={selected.has(p.project_id)}
                onToggleSelect={toggleSelected}
                onClose={(project) => askToClose([project])}
                closing={Boolean(closing)}
                restartButton={
                  <RestartButton
                    project={p}
                    user={user}
                    restarting={restarting}
                    label={t('projectsUi.projects.restart')}
                    title={t('projectsUi.projects.restartSameParams')}
                    deniedTitle={t('projects.restartDenied')}
                    onClick={() => openRestartDialog(p)}
                  />
                }
              />
            ))}
          </div>

          {nextOffset != null && (
            <div className="p-3 border-t border-hairline flex justify-center">
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="px-4 py-1.5 text-sm text-ink bg-paper border border-hairline hover:bg-mist-soft rounded disabled:opacity-50"
              >
                {loadingMore ? t('projectsUi.shared.loading') : t('projectsUi.projects.loadMore', { shown: projects.length, total })}
              </button>
            </div>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        cancelLabel={confirmState.cancelLabel}
        variant={confirmState.variant}
        onConfirm={confirmState.onConfirm}
        onClose={() => setConfirmState((s) => ({ ...s, open: false }))}
      />
    </div>
  )
}
