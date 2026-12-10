import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { Link, useParams, useSearchParams, useLocation, useNavigate } from 'react-router-dom'
import { AlertCircle, ExternalLink, Loader2, Settings, Terminal } from 'lucide-react'

const DIAG_STORAGE_KEY = 'AppFactory:diag:open'
import { apiFetch } from '../utils_api'
import { notify } from '../utils_notify'
import { maskBrand } from '../utils/brand'
import ConfirmDialog from '../components/ConfirmDialog'
import ContainerLogs from '../components/ContainerLogs'
import TabNavigation from '../components/TabNavigation'
import ChatInterface from '../components/ChatInterface'
import MapProgressStrip from '../components/chat/MapProgressStrip'
import ProjectAssistantPanel from '../components/ProjectAssistantPanel'
import DiagnosticDrawer from '../components/chat/DiagnosticDrawer'
import TaskStatusList from '../components/TaskStatusList'
import useProjectEvents from '../hooks/useProjectEvents'
import useProjectActions from '../hooks/useProjectActions'
import { useMessages } from '../hooks/useMessages'
import DelegationApprovalCard from '../components/chat/DelegationApprovalCard'
import { countEventLogDisplay } from '../utils/eventLogFilter'
import { buildPlanTaskStatuses, planTasksBadge } from '../utils/planTaskStatusUtils'
import { OverviewTab, SnapshotsTab, EventsTab, ArtifactsTab, RunsPanel, TraceTab, WorkflowTab } from '../components/monitor'
import { currentRunIdOf, traceUrlWhenRunsPanelHidden } from '../components/monitor/RunsPanel'
import useRunNavigation from '../components/monitor/useRunNavigation'
import OutcomeBand from '../components/monitor/OutcomeBand'
import ProjectActions from '../components/monitor/ProjectActions'
import ProjectAnswer from '../components/monitor/ProjectAnswer'
import { isToolOutputRef } from '../components/monitor/generatedArtifactFiles'
import useWorkspaceFiles from '../components/monitor/useWorkspaceFiles'
import { listedFileCount, workspaceFilesUncounted } from '../components/monitor/workspaceFiles'
import {
  conversationCount,
  decidedApprovals,
  defaultTab,
  projectFailure,
  finalAnswer,
  finalReport,
  progressOf,
  projectState,
} from '../components/monitor/projectOutcome'
import RecoveryBanner from '../components/RecoveryBanner'
import ProjectLaunchSummary from '../components/ProjectLaunchSummary'
import { Badge, Button, EmptyState, LoadingState, PageHeader, Panel } from '../components/ui'
import { useAuth } from '../hooks/useAuth.jsx'
import { usePreferences } from '../preferences/PreferencesProvider'
import { useTranslation } from '../localization/useTranslation'
import {
  buildRestartConfirmMessage,
  createRestartConfirm,
  fetchRestartPreview,
} from '../utils/restartProject.js'

const STATUS_BADGES = {
  running: { tone: 'info' },
  waiting: { tone: 'warning' },
  completed: { tone: 'success' },
  failed: { tone: 'danger' },
  cancelled: { tone: 'neutral' },
  ready: { tone: 'neutral' },
}

export default function ExecutionMonitor({ projectId: propProjectId }) {
  const { projectId: paramProjectId } = useParams()
  const projectId = propProjectId || paramProjectId
  return <ProjectExecutionMonitor key={projectId} projectId={projectId} />
}

function ProjectExecutionMonitor({ projectId }) {
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { resolvedLocale, deviceTheme } = usePreferences()
  const t = useTranslation()
  const formatCount = (count) => count > 0 ? count.toLocaleString(resolvedLocale) : null
  
  const isCreating = searchParams.get('creating') === 'true'
  const rawPromptFromQuery = searchParams.get('prompt')
  let promptFromQueryDecoded = null
  if (rawPromptFromQuery) {
    try { promptFromQueryDecoded = decodeURIComponent(rawPromptFromQuery) } catch { promptFromQueryDecoded = rawPromptFromQuery }
  }
  const promptFromState = location.state && location.state.userPrompt
  const userPrompt = promptFromState || promptFromQueryDecoded

  const [project, setProject] = useState(() => {
    if (isCreating && userPrompt) {
      return { project_id: projectId, user_prompt: userPrompt, status: 'creating', created_at: new Date().toISOString() }
    }
    return null
  })

  const [sseNonce, setSseNonce] = useState(0)
  const [sinceOverride, setSinceOverride] = useState(null)
  const [confirmState, setConfirmState] = useState({ open: false, title: '', message: '', confirmLabel: 'Confirm', variant: 'danger', onConfirm: null })
  const [restarting, setRestarting] = useState(false)
  const [previewCollapsed, setPreviewCollapsed] = useState(false)
  const [runs, setRuns] = useState([])
  const [runsLoading, setRunsLoading] = useState(false)
  const [showRunsPanel, setShowRunsPanel] = useState(false)
  const [archiveRefs, setArchiveRefs] = useState([])
  const [chosenTab, setChosenTab] = useState(null)
  const [reveal, setReveal] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const workspaceRef = useRef(null)
  const summaryPollRef = useRef(null)
  const archiveFetchGenRef = useRef(0)
  // Length-delta misses appends once the events log is at its 5000 cap (trim
  // keeps length flat). Watermark by event id so a new archive.* still reloads.
  const archiveSignalWatermarkRef = useRef('')

  // Diagnostic drawer state. Lifted here so a header toggle button and the
  // Ctrl+I keyboard shortcut both drive the same source of truth. Persists
  // across reloads, defaults to closed.
  const [diagOpen, setDiagOpen] = useState(() => {
    try { return window.localStorage.getItem(DIAG_STORAGE_KEY) === '1' } catch { return false }
  })
  useEffect(() => {
    try { window.localStorage.setItem(DIAG_STORAGE_KEY, diagOpen ? '1' : '0') } catch {}
  }, [diagOpen])
  useEffect(() => {
    function onKey(e) {
      // Ctrl+I toggle (Cmd+I on Mac). Chrome doesn't reserve this on Windows,
      // and the user's other diag shortcut Ctrl+Shift+D was already taken by
      // "Bookmark all tabs". preventDefault for safety on browsers that do
      // bind it (e.g. Safari Reader View).
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'i' || e.key === 'I')) {
        e.preventDefault()
        setDiagOpen(o => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Custom hooks for event handling and actions
  const {
    events,
    allEventsForStreaming,
    mapProgress,
    setEvents,
    pendingApproval, setPendingApproval,
    pendingApprovals, setPendingApprovals,
    pendingDelegationApprovals, setPendingDelegationApprovals,
    authError, setAuthError,
    setStopped,
    stoppedReason, rawStoppedReason, setStoppedReasonKey,
    isExecuting, setIsExecuting,
    isReverting, setIsReverting,
    chatPrefill, setChatPrefill,
    messageResetNonce,
    sandboxNonce,
    finalizedRef, lastExecEventAtRef, lastSeenEventIdRef, notifiedFinalRef,
  } = useProjectEvents({ projectId, project, setProject, sinceOverride, sseNonce })

  const {
    handleApproval, cancelProject, doStopOnly, stopOnly,
    doStopAndRevertToUserAction, stopAndRevertPreviousUserAction,
    doRevertToSnapshot, revertToSnapshot, revertToLastUserMessage,
  } = useProjectActions({
    projectId, project, setProject,
    pendingApproval, setPendingApproval,
    setStopped, setStoppedReasonKey,
    setIsExecuting, setIsReverting,
    setConfirmState, finalizedRef,
    refreshMessages: () => feed.refetch(),
    t,
  })

  // The chat takes this feed instead of opening its own stream, so the answer and the chat share one connection.
  const feed = useMessages(projectId.startsWith('creating-') ? null : projectId, {
    runId: project?.current_run_id || project?.run_id,
    enableSSE: true,
    resetNonce: messageResetNonce,
  })

  const refreshDelegationApprovals = async () => {
    try {
      const params = new URLSearchParams()
      pendingDelegationApprovals.forEach(approval => params.append('approval_ids', approval.data.approval_id))
      const runId = project?.current_run_id || project?.run_id
      if (runId) params.set('run_id', runId)
      const response = await apiFetch(`/projects/${projectId}/messages?${params}`)
      if (!response.ok) return false
      const body = await response.json()
      if (!Array.isArray(body.messages)) return false
      const replacements = new Map()
      const ephemeral = []
      for (const approval of pendingDelegationApprovals) {
        const id = approval.data.approval_id
        const stored = body.messages.find(message => message.type === 'approval' && message.data?.approval_id === id)
        if (stored?.status === 'pending') {
          replacements.set(id, { type: 'approval_requested', data: { ...stored.data, run_id: stored.run_id, type: stored.subtype || stored.data.type } })
        } else if (stored && ['approved', 'rejected', 'superseded', 'cancelled'].includes(stored.status)) replacements.set(id, null)
        else if (stored || approval.data.data?.persisted === true || approval.data.persisted === true) return false
        else ephemeral.push(id)
      }
      if (ephemeral.length) {
        const summaryResponse = await apiFetch(`/projects/${projectId}`)
        if (!summaryResponse.ok) return false
        const summary = await summaryResponse.json()
        if (!Array.isArray(summary.pending_approvals)) return false
        setProject(summary)
        for (const id of ephemeral) {
          const current = summary.pending_approvals.find(item => item.approval_id === id)
          replacements.set(id, current ? { type: 'approval_requested', data: { ...current, type: current.gate_type || current.type } } : null)
        }
      }
      setPendingDelegationApprovals(previous => previous.flatMap(approval => replacements.has(approval.data?.approval_id) ? [replacements.get(approval.data.approval_id)].filter(Boolean) : [approval]))
      return true
    } catch { return false }
  }

  const decideDelegation = async (approval, approved, reason = '') => {
    const result = await handleApproval(approved, { data: approval.data }, reason)
    if (result?.ok === true) {
      setPendingDelegationApprovals(previous => previous.filter(item => item.data?.approval_id !== approval.data?.approval_id))
      return result
    }
    const refreshed = await refreshDelegationApprovals()
    return { ...result, ok: false, refreshed }
  }

  const openRestartDialog = async () => {
    try {
      const preview = await fetchRestartPreview(projectId)
      setConfirmState({
        open: true,
        title: t('projects.confirm.restartTitle'),
        message: buildRestartConfirmMessage(preview, { locale: resolvedLocale, t }),
        confirmLabel: t('projects.runAgain'),
        variant: 'primary',
        onConfirm: createRestartConfirm({
          navigate,
          sourceProjectId: projectId,
          userPrompt: preview.user_prompt,
          setConfirmState,
          setRestarting,
        }),
      })
    } catch (e) {
      notify({ titleKey: 'projectsUi.projects.restartUnavailable', messageKey: 'projectsUi.projects.restartPreviewFailed', error: e, variant: 'error', ttl: 6000 })
    }
  }

  // Fetch project on mount
  useEffect(() => {
    if (projectId.startsWith('creating-')) return
    apiFetch(`/projects/${projectId}`)
      .then(res => {
        if (!res.ok) throw new Error(`Project request failed with ${res.status}`)
        return res.json()
      })
      .then(data => {
        setProject(data)
        try {
          const md = data?.metadata
          const candidate = (md && typeof md === 'object') ? md.last_revert_prefill : null
          if (typeof candidate === 'string' && candidate.trim()) {
            setChatPrefill(prev => prev && prev.trim() ? prev : candidate.trim())
          }
        } catch {}
      })
      .catch(err => {
        console.error('Error fetching project:', err)
        setLoadError(err)
      })
  }, [projectId])

  // Fetch runs
  useEffect(() => {
    if (projectId.startsWith('creating-')) return
    let cancelled = false
    setRuns([])
    setRunsLoading(true)
    apiFetch(`/projects/${projectId}/runs`)
      .then(res => res.json())
      .then(data => { if (!cancelled) setRuns(data.runs || []) })
      .catch(err => console.error('Error fetching runs:', err))
      .finally(() => { if (!cancelled) setRunsLoading(false) })
    return () => { cancelled = true }
  }, [projectId])

  // Archive refs live outside `project` — full-replace setProject would drop them.
  // A generation guard drops older responses so a late list cannot wipe data_copy.
  const reloadArchiveRefs = useCallback(() => {
    if (projectId.startsWith('creating-')) return
    const gen = ++archiveFetchGenRef.current
    apiFetch(`/projects/${projectId}/archive`)
      .then(res => res.json())
      .then(data => {
        if (gen !== archiveFetchGenRef.current) return
        setArchiveRefs(Array.isArray(data?.refs) ? data.refs.filter(isToolOutputRef) : [])
      })
      .catch(err => console.error('Error fetching archive refs:', err))
  }, [projectId])

  useEffect(() => {
    reloadArchiveRefs()
  }, [reloadArchiveRefs])

  useEffect(() => {
    if (events.length === 0) {
      archiveSignalWatermarkRef.current = ''
      return
    }
    const watermark = archiveSignalWatermarkRef.current
    let newestId = watermark
    let hit = false
    for (const e of events) {
      if (e.type !== 'archive.created' && e.type !== 'archive.data_copy_ready') continue
      const id = typeof e.id === 'string' ? e.id : ''
      if (!id) continue
      if (id > watermark) {
        hit = true
        if (id > newestId) newestId = id
      }
    }
    if (!hit) return
    archiveSignalWatermarkRef.current = newestId
    reloadArchiveRefs()
  }, [events, reloadArchiveRefs])

  // Deployment info
  const deploymentsSummary = Array.isArray(project?.deployments) ? project.deployments : []
  const latestDeployment = deploymentsSummary.length ? deploymentsSummary[deploymentsSummary.length - 1] : null
  const latestIngressHost = latestDeployment?.ingress_host || latestDeployment?.host || ''
  // A failed deploy can still carry a host, so the header, band, Preview tab and chat preview all wait for success.
  const appUrl = project?.deploy_status === 'succeeded' && latestIngressHost ? `https://${latestIngressHost}/` : null
  const deployedPreviewStyle = { colorScheme: deviceTheme, backgroundColor: 'Canvas' }
  const hasPreview = !!appUrl
  const showPreview = hasPreview && !previewCollapsed
  const chatPaneClass = showPreview ? 'flex-1 min-w-0 lg:w-1/2 lg:border-r lg:border-hairline' : 'w-full min-w-0'
  const eventLogCount = useMemo(() => countEventLogDisplay(events), [events])

  const tasksBadge = useMemo(
    () => planTasksBadge(project?.plan?.tasks, events, { projectStatus: project?.status }),
    [events, project?.plan?.tasks, project?.status],
  )

  const pageState = projectState({ project, pendingApproval: feed.pendingApproval })
  const finished = pageState === 'completed' || pageState === 'failed' || pageState === 'cancelled'
  const answerMessage = useMemo(() => finalAnswer(feed.messages), [feed.messages])
  const report = useMemo(() => finalReport(project?.artifacts), [project?.artifacts])
  const shownAnswer = finished ? answerMessage : null
  const shownReport = finished ? report : null
  const answerLoad = finished && !shownReport && !shownAnswer && !feed.messages?.length
    ? (feed.isLoading ? 'loading' : feed.error ? 'failed' : undefined)
    : undefined
  const progress = useMemo(
    () => progressOf(buildPlanTaskStatuses(project?.plan?.tasks, events, { projectStatus: project?.status })),
    [events, project?.plan?.tasks, project?.status],
  )
  const activeTabId = chosenTab || defaultTab(pageState, { composerDraft: chatPrefill })
  const workspace = useWorkspaceFiles(projectId, {
    active: activeTabId === 'files',
    sandboxNonce,
    revertNonce: messageResetNonce,
  })
  const fileCount = listedFileCount(workspace.view) + (project?.user_attachments?.length || 0) + archiveRefs.length
  const fileBadge = workspace.view?.truncated ? `${fileCount.toLocaleString(resolvedLocale)}+` : formatCount(fileCount)

  const showTab = (id) => {
    setChosenTab(id)
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    requestAnimationFrame(() => workspaceRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }))
  }

  const reviewApproval = () => {
    showTab('conversation')
    setReveal((prev) => ({ messageId: feed.pendingApproval?.id, nonce: (prev?.nonce ?? 0) + 1 }))
  }

  const activeRunId = project?.current_run_id || project?.run_id
  const currentRunId = currentRunIdOf(activeRunId, runs)
  const {
    knownRuns, resetNavigation, missingRunId, loadFailed, retry,
  } = useRunNavigation({
    projectId, runs, activeRunId: currentRunId,
  })
  // Without the Runs panel its trace link would be gone from the page, so the summary carries it.
  const traceUrlWithoutRunsPanel = traceUrlWhenRunsPanelHidden(knownRuns, currentRunId, runsLoading)

  const conversation = (
    <div className="h-[70vh] min-h-[480px] relative flex flex-col gap-2">
      {mapProgress.length > 0 && <MapProgressStrip progress={mapProgress} />}
      {hasPreview && previewCollapsed && (
        <div className="hidden lg:flex absolute top-3 right-3 z-10">
          <button type="button" onClick={() => setPreviewCollapsed(false)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-paper border border-hairline text-xs text-ink hover:bg-mist-soft">
            <span>{t('projects.showPreview')}</span>
          </button>
        </div>
      )}
      <div className="w-full flex-1 min-h-0 bg-paper rounded-lg border border-hairline overflow-hidden flex">
        <div className={chatPaneClass}>
          <ChatInterface
            projectId={projectId}
            project={project}
            feed={feed}
            reveal={reveal}
            approvalType={pendingApproval?.data.type}
            initialData={pendingApproval?.data.data}
            onApprove={(message) => handleApproval(true, message)}
            onReject={(message, reason) => handleApproval(false, message, reason)}
            pendingApproval={pendingApproval}
            isReverting={isReverting}
            isExecuting={(() => {
              const status = (project?.status || '').toLowerCase().trim()
              const nonExecStatuses = new Set(['', 'initialized', 'cancelled', 'failed', 'completed'])
              const recent = lastExecEventAtRef.current && (Date.now() - lastExecEventAtRef.current < 8000)
              return !finalizedRef.current && !!isExecuting && recent && !pendingApproval && !nonExecStatuses.has(status)
            })()}
            onStop={stopOnly}
            // Pass the full events array — LiveActivity's watermark
            // filter handles apply-once semantics. The previous
            // `events.slice(-50)` was a perf window but lost events in
            // bursts larger than 50 (a single render batch can ingest
            // many SSE deltas when the tab was backgrounded), and the
            // watermark made the window unnecessary for correctness.
            recentEvents={allEventsForStreaming}
            allEvents={allEventsForStreaming}
            prefillInput={chatPrefill}
            messageResetNonce={messageResetNonce}
            diagOpen={diagOpen}
            onToggleDiag={() => setDiagOpen(o => !o)}
          />
        </div>
        {showPreview && (
          <div className="hidden lg:flex w-1/2 flex-col bg-mist-soft">
            <div className="flex items-center justify-between px-3 py-2 border-b border-hairline text-xs text-graphite">
              <span className="font-semibold text-ink">{t('projects.livePreview')}</span>
              <div className="flex items-center gap-2">
                <a href={appUrl} target="_blank" rel="noreferrer" className="text-info underline hover:decoration-2">{t('projects.openNewTab')}</a>
                <button type="button" onClick={() => setPreviewCollapsed(true)} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-paper hover:bg-mist-soft text-xs text-ink"><span>{t('common.hide')}</span></button>
              </div>
            </div>
            <iframe src={appUrl} title={t('projects.deployedPreview')} style={deployedPreviewStyle} className="flex-1 w-full" />
          </div>
        )}
      </div>
    </div>
  )

  const preview = appUrl && (
    <div className="overflow-hidden rounded-lg border border-hairline bg-paper">
      <div className="flex justify-end border-b border-hairline px-4 py-2">
        <a href={appUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-info underline-offset-2 hover:underline">
          {t('projects.openNewTab')}
          <ExternalLink aria-hidden="true" className="size-3.5" />
        </a>
      </div>
      <iframe src={appUrl} title={t('projects.deployedPreview')} style={deployedPreviewStyle} className="block h-[70vh] min-h-[480px] w-full" />
    </div>
  )

  const detailTabs = [
    { label: t('projects.tabs.overview'), content: <OverviewTab project={project} /> },
    { label: t('projects.tabs.trace'), content: <TraceTab key={projectId} projectId={projectId} events={events} /> },
    {
      label: t('projects.tabs.events'),
      badge: formatCount(eventLogCount),
      content: <EventsTab events={events} project={project} projectId={projectId} onStopAndRevertPreviousUserAction={stopAndRevertPreviousUserAction} />,
    },
    {
      label: t('projects.tabs.snapshots'),
      content: <SnapshotsTab projectId={projectId} onRevertToSnapshot={revertToSnapshot} onStopAndRevertPreviousUserAction={stopAndRevertPreviousUserAction} />,
    },
    {
      label: t('projects.tabs.containerLogs'),
      content: project?.environment_id ? (
        <ContainerLogs projectId={projectId} environmentId={project.environment_id} />
      ) : (
        <Panel>
          <EmptyState icon={Terminal} title={t('projects.noSandbox')} description={t('projects.noSandboxDescription')} />
        </Panel>
      ),
    },
    {
      label: t('projects.tabs.workflow'),
      content: (
        <WorkflowTab
          project={project}
          events={events}
          viewer={user}
          runRestored={Boolean(
            runs.find((run) => run.run_id === (project?.current_run_id || project?.run_id))
              ?.restored_from
          )}
        />
      ),
    },
  ]

  const details = (
    <div className="space-y-4">
      <Panel title={t('projects.thisRun')}>
        <ProjectLaunchSummary project={project} viewer={user} traceUrl={traceUrlWithoutRunsPanel} />
        <p className="mt-3 text-xs text-ash">
          {t('projects.projectId')} <span className="font-mono text-graphite">{projectId}</span>
        </p>
      </Panel>
      <RunsPanel
        projectId={projectId}
        activeRunId={activeRunId}
        runs={runs}
        setRuns={setRuns}
        setProject={setProject}
        showRunsPanel={showRunsPanel}
        setShowRunsPanel={setShowRunsPanel}
        setConfirmState={setConfirmState}
        knownRuns={knownRuns}
        resetNavigation={resetNavigation}
        missingRunId={missingRunId}
        loadFailed={loadFailed}
        retry={retry}
        runsLoading={runsLoading}
      />
      <TabNavigation variant="segmented" tabs={detailTabs} />
    </div>
  )

  const tabs = [
    { id: 'answer', label: t('projects.tabs.answer'), content: <ProjectAnswer state={pageState} message={shownAnswer} report={shownReport} load={answerLoad} onRetry={feed.refetch} /> },
    preview && { id: 'preview', label: t('projects.tabs.preview'), content: preview },
    { id: 'files', label: t('projects.tabs.files'), badge: fileBadge, content: <ArtifactsTab project={project} projectId={projectId} archiveRefs={archiveRefs} workspace={workspace} /> },
    { id: 'plan', label: t('projects.tabs.plan'), badge: tasksBadge, content: <TaskStatusList project={project} projectId={projectId} events={events} /> },
    { id: 'conversation', label: t('projects.tabs.conversation'), badge: formatCount(conversationCount(feed.messages)), content: conversation },
    { id: 'details', label: t('projects.tabs.details'), content: details },
  ].filter(Boolean)
  const statusBadge = STATUS_BADGES[pageState]

  return (
    <div className="min-h-full bg-canvas">
      {/* Ephemeral delegation review gates (floating, event-driven) */}
      {pendingDelegationApprovals?.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-full max-w-lg px-4 space-y-2">
          {pendingDelegationApprovals.map((appr) => (
            <DelegationApprovalCard
              key={appr.data?.approval_id}
              approval={appr}
              onApprove={() => decideDelegation(appr, true)}
              onReject={reason => decideDelegation(appr, false, reason)}
              onRefresh={refreshDelegationApprovals}
            />
          ))}
        </div>
      )}
      {!project && loadError ? (
        <EmptyState
          icon={AlertCircle}
          title={t('projects.loadFailed')}
          description={t('projects.loadFailedDescription')}
          action={<Button as={Link} variant="secondary" to="/projects">{t('projects.back')}</Button>}
          className="min-h-[60vh] justify-center"
        />
      ) : !project ? (
        <LoadingState label={t('projects.loading')} className="min-h-[60vh]" />
      ) : (
        <>
          {/* Header */}
          <PageHeader
            title={maskBrand(project.title) || t('common.newProject')}
            status={statusBadge && (
              <Badge tone={statusBadge.tone}>
                {pageState === 'running' && <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
                {t(`projects.status.${pageState}`)}
              </Badge>
            )}
            actions={
              <>
              {project.assistant_available && (
                <ProjectAssistantPanel key={`${projectId}:${currentRunId || ''}`} projectId={projectId}
                  projectTitle={project.title} runId={currentRunId} />
              )}
              <ProjectActions
                state={pageState}
                project={project}
                viewer={user}
                restarting={restarting}
                appUrl={appUrl}
                onStop={stopOnly}
                onStopAndRevert={stopAndRevertPreviousUserAction}
                onCancel={cancelProject}
                onRunAgain={openRestartDialog}
                onRevert={revertToLastUserMessage}
              />
              </>
            }
          />

          {/* Content */}
          <div className="space-y-6 px-4 py-6 sm:px-8">
            {authError && (
              <div className="p-3 rounded-lg border border-danger-line bg-danger-soft text-danger flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-danger flex-shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium mb-1">{t('projects.invalidApiKey')}</div>
                  <div className="text-xs text-danger">{t('projects.updateApiKey')}</div>
                </div>
                <a href="/settings" className="inline-flex items-center gap-1.5 bg-danger-fill hover:bg-danger-fill/90 text-danger-fg text-xs px-3 py-1.5 rounded transition-colors flex-shrink-0">
                  <Settings className="w-3 h-3" /><span>{t('shell.settings')}</span>
                </a>
              </div>
            )}

            {/* Recovery Banner - shows when container/deployment needs recovery */}
            <RecoveryBanner
              project={project}
              onRecoveryComplete={() => {
                // Refresh project data after recovery
                apiFetch(`/projects/${projectId}`)
                  .then(res => res.json())
                  .then(data => setProject(data))
                  .catch(err => console.error('Error refreshing project:', err))
              }}
            />

            <OutcomeBand
              state={pageState}
              project={project}
              answer={shownReport?.content ?? shownAnswer?.content}
              answerLoad={answerLoad}
              onRetryAnswer={feed.refetch}
              composerDraft={chatPrefill}
              onOpenConversation={() => showTab('conversation')}
              fileCount={workspaceFilesUncounted(workspace) ? null : fileCount}
              approvalsDecided={decidedApprovals(feed.messages)}
              progress={progress}
              pendingApproval={feed.pendingApproval}
              failure={projectFailure(events, rawStoppedReason)}
              stoppedReason={stoppedReason}
              appUrl={appUrl}
              onReadAnswer={() => showTab('answer')}
              onShowFiles={() => showTab('files')}
              onShowPlan={() => showTab('plan')}
              onReviewApproval={reviewApproval}
            />

            <div ref={workspaceRef} className="scroll-mt-4">
              <TabNavigation
                tabs={tabs}
                activeTab={Math.max(0, tabs.findIndex((tab) => tab.id === activeTabId))}
                onTabChange={(index) => setChosenTab(tabs[index].id)}
              />
            </div>
          </div>
        </>
      )}
      <ConfirmDialog open={confirmState.open} title={confirmState.title} message={confirmState.message} confirmLabel={confirmState.confirmLabel} cancelLabel={t('common.cancel')} variant={confirmState.variant} onConfirm={confirmState.onConfirm} onClose={() => setConfirmState(s => ({ ...s, open: false }))} />
      <DiagnosticDrawer
        open={diagOpen}
        setOpen={setDiagOpen}
        project={project}
        recentEvents={allEventsForStreaming.slice(-50)}
        allEvents={allEventsForStreaming}
        pendingApproval={pendingApproval}
      />
      {/* DiagnosticDrawer's `recentEvents` slice is fine to keep: that panel
          renders a windowed display, not a state derivation. */}
    </div>
  )
}
