import React from 'react'
import { createRoot } from 'react-dom/client'
import useProjectEvents from '../src/hooks/useProjectEvents'
import NotificationCenter from '../src/components/NotificationCenter'
import { AuthProvider } from '../src/hooks/useAuth.jsx'
import { PreferencesProvider } from '../src/preferences/PreferencesProvider.jsx'

const projectId = 'project-1'
const encoder = new TextEncoder()
const skippedOnReplay = new Set(['project_reverting', 'project_revert_failed', 'project_stopping'])
const stored = []
// The route subscribes before reading history, so an event saved in between
// is replayed and then delivered again from the live queue.
const deliverAgainAfterReplay = []
const openStreams = new Set()
const toasts = []
const result = document.getElementById('result')
const localizedFailure = new URLSearchParams(location.search).has('localizedFailure')
let activeRunId = 'run-a'
let lastEventNumber = 0
let splitTerminalReplay = false
let summaryReads = 0
let summaryResponses = 0
let statusOverride = null
let attachments = []
let attachmentTruncation = {}
let summaryPendingApprovals = []
let terminalAttemptOverride = null
let terminalTransitionOverride = null
let initialAttachments = null
let pauseNextSummary = false
let releaseSummaryRead = null

const summary = () => ({
  project_id: projectId,
  created_at: '2026-09-01T00:00:00Z',
  current_run_id: activeRunId,
  status: statusOverride ?? (activeRunId === 'run-c' ? 'running' : 'initialized'),
  ...(activeRunId === 'run-c' ? { terminal_attempt_id: 'attempt-2' } : {}),
  ...(terminalAttemptOverride ? { terminal_attempt_id: terminalAttemptOverride } : {}),
  ...(terminalTransitionOverride ? { terminal_transition_id: terminalTransitionOverride } : {}),
  current_phase: 'planning',
  metadata: {},
  pending_approvals: summaryPendingApprovals,
  user_attachments: attachments,
  user_attachments_truncated: Object.values(attachmentTruncation).some(Boolean),
  user_attachments_truncated_by_source: attachmentTruncation,
})

const frame = (event) => encoder.encode(
  `event: ${event.type}\ndata: ${JSON.stringify(event.data)}\nid: ${event.id}\n\n`,
)

function emit(type, runId, data = {}) {
  lastEventNumber += 1
  const event = {
    id: 'event-' + String(lastEventNumber).padStart(4, '0'),
    type,
    runId,
    data: { ...data, project_id: projectId, run_id: runId },
  }
  stored.push(event)
  openStreams.forEach((controller) => controller.enqueue(frame(event)))
  return event.id
}

window.addEventListener('app-notify', (event) => toasts.push(event.detail?.titleKey ?? event.detail?.title))

window.fetch = async (input, options = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, window.location.origin)
  if (url.pathname === `/api/projects/${projectId}/events`) {
    const runId = url.searchParams.get('run_id')
    const stream = new ReadableStream({
      start(controller) {
        openStreams.add(controller)
        options.signal?.addEventListener('abort', () => {
          openStreams.delete(controller)
          controller.error(new DOMException('Aborted', 'AbortError'))
        }, { once: true })
        const history = stored
          .filter((event) => !skippedOnReplay.has(event.type))
          .filter((event) => !runId || !event.runId || event.runId === runId)
        const finishReplay = (events) => {
          if (options.signal?.aborted) return
          events.forEach((event) => controller.enqueue(frame(event)))
          controller.enqueue(encoder.encode('event: replay_complete\ndata: {}\n\n'))
          deliverAgainAfterReplay.splice(0).forEach((event) => controller.enqueue(frame(event)))
        }
        if (splitTerminalReplay && runId === 'run-c') {
          controller.enqueue(frame(history[0]))
          setTimeout(() => finishReplay(history.slice(1)), 25)
        } else {
          finishReplay(history)
        }
      },
    })
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } })
  }
  if (url.pathname === `/api/projects/${projectId}`) {
    summaryReads += 1
    const data = summary()
    if (pauseNextSummary) {
      pauseNextSummary = false
      await new Promise(resolve => { releaseSummaryRead = resolve })
    }
    summaryResponses += 1
    return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } })
  }
  throw new Error('Unexpected request: ' + url.pathname)
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function waitFor(predicate, message) {
  const deadline = performance.now() + 6000
  while (!predicate()) {
    if (performance.now() > deadline) throw new Error(message)
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
}

let hook = null
let setProject = null
let projectOnPage = null
let deferredProjectUpdates = null

function setProjectFromEvents(update) {
  if (deferredProjectUpdates) deferredProjectUpdates.push(update)
  else setProject(update)
}

function Probe() {
  const [project, updateProject] = React.useState(() => initialAttachments ? { ...summary(), user_attachments: initialAttachments } : summary())
  setProject = updateProject
  projectOnPage = project
  hook = useProjectEvents({ projectId, project, setProject: setProjectFromEvents })
  return null
}

let root = null
function closePage() {
  root?.unmount()
  root = null
  hook = null
}

function openPage() {
  closePage()
  root = createRoot(document.getElementById('root'))
  root.render(localizedFailure ? <AuthProvider><PreferencesProvider><NotificationCenter /><Probe /></PreferencesProvider></AuthProvider> : <Probe />)
}

function switchRun(runId) {
  activeRunId = runId
  setProject(summary())
}

const loggedIds = () => (hook?.events || []).map((event) => event.id)
const logIs = (expected) => JSON.stringify(loggedIds()) === JSON.stringify(expected)
const revertAnnouncements = () => toasts.filter((title) => title === 'runEvents.reverted').length

async function verifyRunSwitchAfterRevert() {
  const shared = emit('snapshot_created', null)
  const created = emit('container_created', 'run-a')
  emit('project_reverting', 'run-a', { requested_target: { type: 'message_sequence', sequence: 3 } })
  const reverted = emit('project_reverted', 'run-a', { prefill_input: 'Earlier draft' })
  const checkout = emit('container_checkout', 'run-a')
  const otherCreated = emit('container_created', 'run-b')
  const otherTested = emit('container_tested', 'run-b')
  const runA = [shared, created, reverted, checkout]
  const runB = [shared, otherCreated, otherTested]

  openPage()
  await waitFor(() => loggedIds().at(-1) === checkout, 'Run A history did not replay')
  assert(logIs(runA), 'Run A log after load: ' + loggedIds().join(', '))

  switchRun('run-b')
  await waitFor(() => loggedIds().at(-1) === otherTested, 'Run B history did not replay')
  assert(logIs(runB), 'Run B log after switching from A: ' + loggedIds().join(', '))

  switchRun('run-a')
  await waitFor(() => loggedIds().at(-1) === checkout, 'Run A history did not replay again')
  assert(logIs(runA), 'Run A log after A → B → A: ' + loggedIds().join(', '))

  assert(hook.chatPrefill === '', 'A replayed revert prefilled the composer: ' + hook.chatPrefill)
  assert(hook.messageResetNonce === 0, 'A replayed revert reset the composer')
  assert(!toasts.includes('Project reverted'), 'A replayed revert was announced')
  return checkout
}

async function verifyRefreshDuringRevert(lastHistoryId) {
  emit('project_reverting', 'run-a', { requested_target: { type: 'message_sequence', sequence: 5 } })
  await waitFor(() => hook?.isReverting, 'The live revert did not start')

  openPage()
  await waitFor(() => loggedIds().includes(lastHistoryId), 'The refreshed page did not replay the Run')
  const reverted = emit('project_reverted', 'run-a', { prefill_input: 'Reverted message' })
  await waitFor(() => loggedIds().includes(reverted), 'The revert outcome did not arrive')

  assert(
    hook.chatPrefill === 'Reverted message',
    'A revert finishing after a refresh left the composer prefill as ' + JSON.stringify(hook.chatPrefill),
  )
  assert(hook.messageResetNonce === 1, 'A revert finishing after a refresh reset the composer ' + hook.messageResetNonce + ' times')
  assert(toasts.includes('runEvents.reverted'), 'A revert finishing after a refresh was not announced')
}

async function verifyOutcomeInHistoryAndLiveQueue() {
  emit('project_reverting', 'run-a', { requested_target: { type: 'message_sequence', sequence: 9 } })
  await waitFor(() => hook?.isReverting, 'The last live revert did not start')

  closePage()
  const reverted = emit('project_reverted', 'run-a', { prefill_input: 'Replayed and queued' })
  deliverAgainAfterReplay.push(stored.at(-1))
  const announced = revertAnnouncements()
  openPage()
  await waitFor(() => loggedIds().includes(reverted), 'The reloaded page did not replay the revert outcome')
  const later = emit('container_tested', 'run-a')
  await waitFor(() => loggedIds().includes(later), 'The event after the queued copy did not arrive')

  const copies = loggedIds().filter((id) => id === reverted).length
  assert(copies === 1, 'The Events log holds the revert outcome ' + copies + ' times')
  assert(hook.messageResetNonce === 0, 'An outcome both replayed and queued after a reload reset the composer ' + hook.messageResetNonce + ' times')
  assert(revertAnnouncements() === announced, 'An outcome both replayed and queued after a reload was announced ' + (revertAnnouncements() - announced) + ' times')
  assert(hook.chatPrefill === '', 'An outcome both replayed and queued after a reload prefilled the composer with ' + JSON.stringify(hook.chatPrefill))
}

async function verifyResumeAfterHistoricalFailure() {
  closePage()
  activeRunId = 'run-c'
  splitTerminalReplay = true
  const oldFailure = emit('project_failed', 'run-c', {
    attempt_id: 'attempt-1', transition_id: 'run-c:attempt-1:terminal:failed',
    status: 'failed', error: 'old failure',
  })
  const resumed = emit('project_started', 'run-c', { attempt_id: 'attempt-2' })
  const failureToasts = toasts.filter((title) => title === 'runEvents.failed').length

  openPage()
  await waitFor(() => loggedIds().includes(resumed), 'The resumed attempt was lost after historical failure')
  const progress = emit('task_attempt', 'run-c', { attempt_id: 'attempt-2' })
  await waitFor(() => loggedIds().includes(progress), 'The subscription closed before resumed progress')

  assert(loggedIds().includes(oldFailure), 'The historical failure disappeared from the Events log')
  assert(hook.stopped === false, 'The old failure stopped the resumed attempt')
  assert(hook.stoppedReason === null, 'The old failure left a stopped reason')
  assert(toasts.filter((title) => title === 'runEvents.failed').length === failureToasts,
    'The old failure announced a new failure')

  emit('project_failed', 'run-c', { attempt_id: 'attempt-2', status: 'failed', error: 'current failure' })
  await waitFor(() => hook?.stopped, 'The live failure did not stop the current attempt')
  const lateProgress = emit('task_attempt', 'run-c', { attempt_id: 'attempt-2' })
  await waitFor(() => loggedIds().includes(lateProgress), 'Late progress disappeared from the Events log')
  assert(hook.stopped && !hook.isExecuting, 'Late progress restarted the failed attempt')
  const nextStart = emit('project_started', 'run-c', { attempt_id: 'attempt-3' })
  await waitFor(() => loggedIds().includes(nextStart) && hook?.stopped === false,
    'The subscription closed before the next live attempt')
  const nextProgress = emit('task_attempt', 'run-c', { attempt_id: 'attempt-3' })
  await waitFor(() => loggedIds().includes(nextProgress), 'The next attempt lost its progress')
  assert(hook.isExecuting && hook.stoppedReason === null, 'The next attempt kept the failure state')
}

async function verifyFailedRevertRefreshesSummary() {
  emit('project_reverting', activeRunId)
  await waitFor(() => hook?.isReverting, 'The failed revert did not begin')
  const stopped = emit('project_stopped', activeRunId, { reason: 'Reverting' })
  await waitFor(() => loggedIds().includes(stopped), 'The revert stop did not arrive')
  const before = summaryReads
  const failed = emit('project_revert_failed', activeRunId, { error: 'snapshot missing' })
  await waitFor(() => loggedIds().includes(failed), 'The failed revert event did not arrive')
  await waitFor(() => summaryReads > before, 'A failed revert did not refresh the project summary')
}

const attachment = (id) => ({ id, filename: 'report.txt', source: 'agent' })
const finishUpload = (status = 'completed') => emit('tool_executed', activeRunId, {
  tool_id: 'attachment_upload_from_sandbox', status,
})

async function verifySandboxUploadRefreshesAttachments() {
  activeRunId = 'attachment-run'
  statusOverride = 'completed'
  openPage()
  await waitFor(() => hook?.stopped && openStreams.size === 1, 'Completed project did not open')
  const before = summaryReads
  const failed = finishUpload('error')
  const unrelated = emit('tool_executed', activeRunId, { tool_id: 'read_file', status: 'completed' })
  await waitFor(() => loggedIds().includes(failed) && loggedIds().includes(unrelated), 'Tool events did not arrive')
  assert(summaryReads === before, 'Failed upload or unrelated tool refreshed the project summary')

  attachments = [attachment('attachment-1')]
  const uploaded = finishUpload()
  await waitFor(() => loggedIds().includes(uploaded), 'Successful upload did not arrive')
  await waitFor(() => projectOnPage?.user_attachments?.[0]?.id === 'attachment-1',
    'Successful sandbox upload left the project attachments stale')
  assert(summaryReads === before + 1, 'Successful upload did not refresh once')

  pauseNextSummary = true
  attachments = [...attachments, attachment('attachment-2')]
  const slowUpload = finishUpload()
  await waitFor(() => loggedIds().includes(slowUpload) && releaseSummaryRead, 'Summary refresh did not start')
  const approvalDuringUpload = emit('approval_requested', activeRunId, {
    approval_id: 'approval-during-upload', gate_type: 'plan', data: {},
  })
  await waitFor(() => loggedIds().includes(approvalDuringUpload) &&
    projectOnPage?.pending_approvals?.some(item => item.approval_id === 'approval-during-upload'),
    'New approval did not reach the project while the attachment GET was paused')

  attachments = [...attachments, attachment('attachment-3')]
  attachmentTruncation = { agent: true }
  const nextUpload = finishUpload()
  await waitFor(() => loggedIds().includes(nextUpload), 'Next upload did not arrive during summary refresh')
  assert(summaryReads === before + 2, 'Attachment refreshes overlapped')
  releaseSummaryRead()
  await waitFor(() => projectOnPage?.user_attachments?.at(-1)?.id === 'attachment-3',
    'An upload finishing during an in-flight refresh was lost')
  assert(projectOnPage?.pending_approvals?.some(item => item.approval_id === 'approval-during-upload'),
    'Attachment refresh discarded an approval received during the GET')
  assert(projectOnPage?.user_attachments_truncated === true &&
    projectOnPage?.user_attachments_truncated_by_source?.agent === true,
    'Attachment refresh did not update the truncation fields')

  pauseNextSummary = true
  releaseSummaryRead = null
  terminalAttemptOverride = 'attempt-after-start'
  const started = emit('project_started', activeRunId)
  await waitFor(() => loggedIds().includes(started) && releaseSummaryRead, 'Earlier lifecycle summary did not start')
  attachments = [...attachments, attachment('attachment-after-start')]
  finishUpload()
  await waitFor(() => projectOnPage?.user_attachments?.at(-1)?.id === 'attachment-after-start',
    'Upload refresh while a lifecycle summary was in flight did not apply')
  const storedApproval = { approval_id: 'run-approval', gate_type: 'plan', data: {} }
  summaryPendingApprovals = [...projectOnPage.pending_approvals, storedApproval]
  const approval = emit('approval_requested', activeRunId, storedApproval)
  await waitFor(() => loggedIds().includes(approval) &&
    projectOnPage?.pending_approvals?.some(item => item.approval_id === 'run-approval'),
    'New approval did not reach the project while the earlier summary was paused')

  const beforeFreshSummary = summaryReads
  const completedBefore = summaryResponses
  releaseSummaryRead()
  await waitFor(() => summaryResponses > completedBefore, 'Earlier lifecycle summary did not finish')
  await waitFor(() => projectOnPage?.terminal_attempt_id === 'attempt-after-start',
    'Attachment refresh left the full lifecycle summary stale')
  assert(summaryReads === beforeFreshSummary + 1,
    'The superseded lifecycle response did not trigger one fresh full summary')
  await new Promise(resolve => requestAnimationFrame(resolve))
  await new Promise(resolve => requestAnimationFrame(resolve))
  assert(projectOnPage?.user_attachments?.at(-1)?.id === 'attachment-after-start',
    'An older lifecycle response hid an attachment after its upload refresh')
  assert(projectOnPage?.pending_approvals?.some(item => item.approval_id === 'run-approval'),
    'An older lifecycle response discarded a newer approval event')

  const transition = activeRunId + ':attempt-after-start:terminal:failed'
  terminalTransitionOverride = transition
  statusOverride = 'failed'
  pauseNextSummary = true
  releaseSummaryRead = null
  emit('terminal_sync', activeRunId, {
    event: {
      type: 'project_failed', event_id: 'event-9999',
      data: {
        transition_id: transition, attempt_id: 'attempt-after-start',
        status: 'failed', run_id: activeRunId,
      },
    },
  })
  await waitFor(() => releaseSummaryRead, 'Terminal verification summary did not start')
  attachments = [...attachments, attachment('attachment-after-terminal')]
  finishUpload()
  await waitFor(() => projectOnPage?.user_attachments?.at(-1)?.id === 'attachment-after-terminal',
    'Upload refresh while terminal verification was in flight did not apply')
  releaseSummaryRead()
  await waitFor(() => projectOnPage?.status === 'failed',
    'Attachment refresh prevented the verified terminal summary from applying')
  assert(projectOnPage?.user_attachments?.at(-1)?.id === 'attachment-after-terminal',
    'Terminal summary rolled back a newer attachment')
  await verifyQueuedFullAndAttachmentUpdates()

  closePage()
  activeRunId = 'attachment-replay'
  terminalAttemptOverride = null
  terminalTransitionOverride = null
  statusOverride = 'completed'
  summaryPendingApprovals = []
  initialAttachments = attachments
  const beforeReplay = summaryReads
  attachments = [...attachments, attachment('attachment-4'), attachment('attachment-5')]
  finishUpload()
  const replayed = finishUpload()
  openPage()
  await waitFor(() => loggedIds().includes(replayed), 'Completed upload events did not replay')
  await waitFor(() => projectOnPage?.user_attachments?.at(-1)?.id === 'attachment-5',
    'Replay did not refresh missing attachments')
  assert(summaryReads === beforeReplay + 1, 'Upload history should refresh the summary once')
  initialAttachments = null
}

async function verifyQueuedFullAndAttachmentUpdates() {
  deferredProjectUpdates = []
  terminalAttemptOverride = 'attempt-from-queued-summary'
  emit('approval_updated', activeRunId, { approval_id: 'run-approval', gate_type: 'plan', data: {} })
  await waitFor(() => deferredProjectUpdates.length === 1, 'Accepted full summary was not queued')

  attachments = [...attachments, attachment('attachment-from-queued-summary')]
  finishUpload()
  await waitFor(() => deferredProjectUpdates.length === 2, 'Accepted attachment refresh was not queued')

  const updates = deferredProjectUpdates
  deferredProjectUpdates = null
  setProject(project => updates.reduce((current, update) => update(current), project))
  await waitFor(() => projectOnPage?.user_attachments?.at(-1)?.id === 'attachment-from-queued-summary',
    'Queued attachment refresh was not applied')
  assert(projectOnPage?.terminal_attempt_id === 'attempt-from-queued-summary',
    'Attachment refresh skipped full lifecycle metadata queued in the same batch')
}


async function verify() {
  sessionStorage.clear()
  if (localizedFailure) {
    localStorage.setItem('appfactory:guest-preferences:locale', 'ru')
    activeRunId = 'run-c'
    emit('project_failed', 'run-c', { attempt_id: 'attempt-1', status: 'failed', error: 'Historical model error' })
    const resumed = emit('project_started', 'run-c', { attempt_id: 'attempt-2' })
    openPage()
    await waitFor(() => loggedIds().includes(resumed), 'Historical replay did not finish')
    assert(toasts.length === 0, 'An old failure raised a toast')
    const id = emit('project_failed', 'run-c', { attempt_id: 'attempt-2', status: 'failed', error: 'Current model error' })
    await waitFor(() => loggedIds().includes(id) && hook?.stopped, 'Live failure did not stop the run')
    await waitFor(() => document.body.textContent.includes('Проект завершился с ошибкой'), 'Live failure was not announced in Russian')
    assert(document.body.textContent.includes('Следующие шаги указаны в сводке вверху страницы'), 'Failure toast omitted the recovery direction')
    assert(hook.stoppedReason === 'Current model error', 'Stored error text was changed')
    assert(!document.body.textContent.includes('Current model error'), 'Notification exposed raw error text')
    const failureToastCount = toasts.length
    activeRunId = 'run-d'
    statusOverride = 'completed'
    openPage()
    await waitFor(() => hook?.stopped, 'Completed project did not show its saved status')
    assert(toasts.length === failureToastCount, 'Opening an already completed project raised a toast')

    activeRunId = 'run-e'
    statusOverride = 'running'
    openPage()
    await waitFor(() => hook && !hook.stopped, 'Running project did not open')
    setProject({ ...summary(), status: 'completed' })
    await waitFor(() => document.body.textContent.includes('Проект завершён'), 'A project completed in this view was not announced')
    result.textContent = 'PASS: localized live failure and completion, untouched error detail, silent historical failure and prior completion'
    return
  }
  const lastHistoryId = await verifyRunSwitchAfterRevert()
  await verifyRefreshDuringRevert(lastHistoryId)
  await verifyOutcomeInHistoryAndLiveQueue()
  await verifyResumeAfterHistoricalFailure()
  await verifyFailedRevertRefreshesSummary()
  await verifySandboxUploadRefreshesAttachments()
  result.textContent = 'PASS: run history, revert replay, and resumed progress after historical failure'
  result.style.color = '#86efac'
}

verify().catch((error) => {
  result.textContent = 'FAIL: ' + error.message
  result.style.color = '#fca5a5'
})
