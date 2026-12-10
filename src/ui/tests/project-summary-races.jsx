import React from 'react'
import { createRoot } from 'react-dom/client'
import useProjectEvents from '../src/hooks/useProjectEvents'

const projectId = 'summary-races'
const encoder = new TextEncoder()
const streams = new Set()
let serverProject
let renderedProject
let updateProject
let hook
let root
let eventNumber = 0
let held = []
let replayCompleteOnConnect = true
let holdNext = false
let nextStatus = 200

function summary(status = 'running', attempt = 'attempt-1', run = 'run-1') {
  return {
    project_id: projectId, created_at: '2026-11-03T00:00:00Z',
    current_run_id: run, current_phase: 'execution', status,
    terminal_attempt_id: attempt, pending_approvals: [], metadata: {},
  }
}

window.fetch = async (input, options = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
  if (url.pathname === `/api/projects/${projectId}/events`) {
    const stream = new ReadableStream({
      start(controller) {
        const entry = { controller, run: url.searchParams.get('run_id') }
        streams.add(entry)
        options.signal?.addEventListener('abort', () => {
          streams.delete(entry)
          controller.error(new DOMException('Aborted', 'AbortError'))
        }, { once: true })
        if (replayCompleteOnConnect) controller.enqueue(encoder.encode('event: replay_complete\ndata: {}\n\n'))
      },
    })
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } })
  }
  if (url.pathname === `/api/projects/${projectId}`) {
    const body = JSON.stringify(serverProject)
    const status = nextStatus
    nextStatus = 200
    const response = () => new Response(body, { status, headers: { 'Content-Type': 'application/json' } })
    if (holdNext) {
      holdNext = false
      return new Promise(resolve => held.push(() => resolve(response())))
    }
    return response()
  }
  throw new Error('Unexpected request: ' + url.pathname)
}

function emit(type, { withId = true, ...payload } = {}) {
  const id = 'event-' + String(++eventNumber).padStart(6, '0')
  const data = { project_id: projectId, run_id: serverProject.current_run_id, ...payload }
  const frame = encoder.encode(`event: ${type}\ndata: ${JSON.stringify(data)}\n${withId ? `id: ${id}\n` : ''}\n`)
  streams.forEach(({ controller }) => controller.enqueue(frame))
  return id
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

const paint = () => new Promise(resolve => requestAnimationFrame(resolve))
async function settle() {
  await paint()
  await paint()
  await paint()
}
async function waitFor(predicate, message) {
  const deadline = performance.now() + 3000
  while (!predicate()) {
    if (performance.now() > deadline) throw new Error(message)
    await paint()
  }
}

export function Probe() {
  const [project, setProject] = React.useState(serverProject)
  renderedProject = project
  updateProject = setProject
  hook = useProjectEvents({ projectId, project, setProject })
  return null
}

async function mount(status = 'running', { replayComplete = true } = {}) {
  replayCompleteOnConnect = replayComplete
  root?.unmount()
  held.splice(0).forEach(release => release())
  holdNext = false
  nextStatus = 200
  serverProject = summary(status)
  hook = null
  root = createRoot(document.getElementById('root'))
  root.render(<Probe />)
  await waitFor(() => hook && streams.size === 1, 'Subscription did not open')
  await settle()
}

async function holdSummary(type, status) {
  serverProject = summary(status)
  holdNext = true
  emit(type, { error: 'Attempt failed', reason: 'User cancelled' })
  await waitFor(() => held.length === 1, 'Summary request did not start: ' + type)
}

function assertRunning() {
  assert(renderedProject.status === 'running', 'Old response restored ' + renderedProject.status)
  assert(renderedProject.terminal_attempt_id === 'attempt-2', 'Old response restored a previous attempt')
  assert(!hook.stopped && hook.isExecuting, 'Old response stopped the running attempt')
}

async function delayedResponse(type, status, startType = 'project_started', withId = true) {
  await mount()
  await holdSummary(type, status)
  serverProject = summary('running', 'attempt-2')
  emit(startType, { withId, attempt_id: 'attempt-2' })
  await waitFor(() => renderedProject.terminal_attempt_id === 'attempt-2' && hook.isExecuting,
    'The new attempt did not start')
  held.shift()()
  await settle()
  assertRunning()
  const progress = emit('task_attempt')
  await waitFor(() => hook.events.some(event => event.id === progress), 'Resumed progress was lost')
}

async function switchedRun() {
  await mount()
  await holdSummary('project_failed', 'failed')
  serverProject = summary('running', 'attempt-2', 'run-2')
  updateProject(serverProject)
  await waitFor(() => [...streams].some(entry => entry.run === 'run-2'), 'Run did not switch')
  emit('project_started')
  await waitFor(() => hook.isExecuting, 'Switched Run did not start')
  held.shift()()
  await settle()
  assert(renderedProject.current_run_id === 'run-2', 'Old response switched the active Run')
  assertRunning()
}

async function phaseStartDuringReplayAndLive() {
  await mount('completed', { replayComplete: false })
  await holdSummary('phase.planning.started', 'completed')
  await waitFor(() => renderedProject.current_phase === 'planning', 'Historical phase did not arrive')
  assert(renderedProject.status === 'completed', 'Historical phase start reopened a completed project')
  held.shift()()
  await waitFor(() => renderedProject.current_phase === 'execution', 'Saved summary did not arrive')

  emit('replay_complete', { withId: false })
  await holdSummary('phase.planning.started', 'running')
  await waitFor(() => renderedProject.status === 'running', 'Live phase start did not update project status')
  held.shift()()
}

async function liveStartBeforeSummary() {
  await mount('failed')
  serverProject = summary('running', 'attempt-2')
  holdNext = true
  emit('project_started')
  await waitFor(() => held.length === 1, 'Start summary did not begin')
  await settle()
  assert(renderedProject.status === 'running', 'Live start still displays the old failed status')
  assert(!hook.stopped && hook.isExecuting, 'Live start is still stopped')
  held.shift()()
  await waitFor(() => renderedProject.terminal_attempt_id === 'attempt-2', 'Start summary was discarded')
}

async function queuedRunSwitch() {
  await mount()
  await holdSummary('project_failed', 'failed')
  serverProject = summary('running', 'attempt-2', 'run-2')
  updateProject(serverProject)
  held.shift()()
  await settle()
  assert(renderedProject.current_run_id === 'run-2', 'A response replaced the queued Run switch')
}

async function currentFailure() {
  await mount()
  await holdSummary('project_failed', 'failed')
  held.shift()()
  await waitFor(() => renderedProject.status === 'failed' && hook.stopped, 'Current failure was discarded')
  assert(!hook.isExecuting, 'Current failure is still executing')
}

async function delayedStartAfterTerminal(type, status) {
  await mount()
  await holdSummary('project_started', 'running')
  serverProject = summary(status)
  emit(type, { error: 'Attempt failed', reason: 'User cancelled' })
  await waitFor(() => renderedProject.status === status, 'Terminal summary did not arrive')
  held.shift()()
  await settle()
  assert(renderedProject.status === status && hook.stopped && !hook.isExecuting,
    'A late start response replaced the terminal state')
}

function terminalSync() {
  const transition = 'run-1:attempt-1:terminal:failed'
  serverProject = { ...summary('failed'), terminal_transition_id: transition }
  emit('terminal_sync', { event: {
    type: 'project_failed', event_id: 'event-' + String(eventNumber + 1).padStart(6, '0'),
    data: { run_id: 'run-1', attempt_id: 'attempt-1', transition_id: transition, status: 'failed' },
  } })
}

async function delayedTerminalSync() {
  await mount()
  holdNext = true
  terminalSync()
  await waitFor(() => held.length === 1, 'Terminal verification did not start')
  serverProject = summary('running', 'attempt-2')
  emit('project_started', { withId: false })
  await waitFor(() => renderedProject.terminal_attempt_id === 'attempt-2', 'New attempt did not load')
  held.shift()()
  await settle()
  assertRunning()
}

async function startBeforeTerminalSync() {
  await mount()
  await holdSummary('project_started', 'running')
  terminalSync()
  await waitFor(() => renderedProject.status === 'failed' && hook.stopped, 'Verified failure did not apply')
  held.shift()()
  await settle()
  assert(renderedProject.status === 'failed' && hook.stopped && !hook.isExecuting,
    'A late start response replaced the verified failure')
}

async function failedRead() {
  await mount()
  nextStatus = 503
  serverProject = { detail: 'Temporarily unavailable' }
  emit('deploy_succeeded')
  await settle()
  assert(renderedProject.project_id === projectId && renderedProject.status === 'running',
    'HTTP error replaced the project summary')
}

async function verify() {
  const cases = [
    ['phase start during replay and live', phaseStartDuringReplayAndLive],
    ['failed response after resume', () => delayedResponse('project_failed', 'failed')],
    ['completed response after resume', () => delayedResponse('project_completed', 'completed')],
    ['stopped response after resume', () => delayedResponse('project_stopped', 'cancelled')],
    ['start response after another start', () => delayedResponse('project_started', 'running')],
    ['response after phase start', () => delayedResponse('project_failed', 'failed', 'phase.execution.started')],
    ['start without event ID', () => delayedResponse('project_failed', 'failed', 'project_started', false)],
    ['response after Run switch', switchedRun],
    ['response during queued Run switch', queuedRunSwitch],
    ['live start before summary', liveStartBeforeSummary],
    ['current failure', currentFailure],
    ['start response after failure', () => delayedStartAfterTerminal('project_failed', 'failed')],
    ['start response after completion', () => delayedStartAfterTerminal('project_completed', 'completed')],
    ['start response after stop', () => delayedStartAfterTerminal('project_stopped', 'cancelled')],
    ['terminal verification after resume without ID', delayedTerminalSync],
    ['start response after terminal verification', startBeforeTerminalSync],
    ['revert response after resume', () => delayedResponse('project_reverted', 'initialized')],
    ['approval response after resume', () => delayedResponse('approval_given', 'running')],
    ['deployment response after resume', () => delayedResponse('deploy_succeeded', 'running')],
    ['failed summary read', failedRead],
  ]
  const failures = []
  for (const [name, run] of cases) {
    try { await run() } catch (error) { failures.push(`${name}: ${error.message}`) }
  }
  root?.unmount()
  const result = document.getElementById('result')
  result.textContent = failures.length ? 'FAIL: ' + failures.join('; ') : `PASS: ${cases.length} project summary race checks`
}

verify().catch(error => { document.getElementById('result').textContent = 'FAIL: ' + error.message })
