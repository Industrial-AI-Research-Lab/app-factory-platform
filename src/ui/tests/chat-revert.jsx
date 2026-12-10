import React from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import NotificationCenter from '../src/components/NotificationCenter'
import ExecutionMonitor from '../src/pages/ExecutionMonitor'
import { AuthProvider } from '../src/hooks/useAuth'
import '../src/index.css'

const projectId = 'project-1'
const revertedText = 'Add a dark theme'
const messages = [
  { id: 'm1', type: 'user', content: 'Build a todo app', sequence: 1, timestamp: '2026-09-23T10:00:00Z' },
  { id: 'm2', type: 'user', content: revertedText, sequence: 2, timestamp: '2026-09-23T10:01:00Z' },
]
const encoder = new TextEncoder()
const stored = []
const result = document.getElementById('result')
let revertRequest = null
let summaryReads = 0
let olderRevertDraft = false
let sentMessage = null

function heldOpenStream(options, frames) {
  const stream = new ReadableStream({
    start(controller) {
      options.signal?.addEventListener(
        'abort',
        () => controller.error(new DOMException('Aborted', 'AbortError')),
        { once: true },
      )
      frames.forEach((frame) => controller.enqueue(encoder.encode(frame)))
    },
  })
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } })
}

window.fetch = async (input, options = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, window.location.origin)
  const method = options.method || 'GET'
  if (method === 'POST' && url.pathname === `/api/projects/${projectId}/revert`) {
    return new Promise((resolve, reject) => { revertRequest = { resolve, reject } })
  }
  if (method === 'POST' && url.pathname === `/api/projects/${projectId}/messages`) {
    sentMessage = { runId: url.searchParams.get('run_id'), content: JSON.parse(options.body).content }
    return new Response(JSON.stringify({ routed_to: 'llm/answer' }), { headers: { 'Content-Type': 'application/json' } })
  }
  if (method !== 'GET') throw new Error('Unexpected request: ' + method + ' ' + url.pathname)
  if (url.pathname === `/api/projects/${projectId}/events`) {
    return heldOpenStream(options, [
      ...stored.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event.data)}\nid: ${event.id}\n\n`),
      'event: replay_complete\ndata: {}\n\n',
    ])
  }
  if (url.pathname === `/api/projects/${projectId}/messages/stream`) return heldOpenStream(options, [])
  let value = {}
  if (url.pathname === `/api/projects/${projectId}`) {
    summaryReads += 1
    value = {
      project_id: projectId,
      created_at: '2026-09-23T09:59:00Z',
      current_run_id: 'run-a',
      status: 'completed',
      current_phase: 'completed',
      pending_approvals: [],
      metadata: olderRevertDraft ? { last_revert_prefill: 'Draft of an older revert' } : {},
    }
  } else if (url.pathname === `/api/projects/${projectId}/runs`) value = { runs: [] }
  else if (url.pathname === `/api/projects/${projectId}/messages`) value = { messages, latest_sequence: messages.length }
  return new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } })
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

const frames = (count) => new Promise((resolve) => {
  const step = (left) => (left ? requestAnimationFrame(() => step(left - 1)) : resolve())
  step(count)
})

const button = (label) => [...document.querySelectorAll('button')]
  .find((element) => element.textContent.trim() === label)
const composerText = () => document.querySelector('textarea')?.value
const showsNotice = (text) => document.getElementById('notices')?.textContent.includes(text)
const conversationTab = () => [...document.querySelectorAll('[role="tab"]')]
  .find((tab) => tab.textContent.trim().startsWith('Conversation'))

let root = null
async function openPage({ draftWaiting = false } = {}) {
  root?.unmount()
  const reads = summaryReads
  root = createRoot(document.getElementById('root'))
  root.render(
    <MemoryRouter initialEntries={[`/monitor/${projectId}`]}>
      <AuthProvider>
        <ExecutionMonitor projectId={projectId} />
        <div id="notices"><NotificationCenter /></div>
      </AuthProvider>
    </MemoryRouter>,
  )
  await waitFor(() => summaryReads > reads && conversationTab(), 'The page did not load the project')
  if (draftWaiting) {
    await waitFor(() => conversationTab().getAttribute('aria-selected') === 'true', 'A reverted message waiting for the composer did not open Conversation')
  } else {
    conversationTab().click()
  }
  await waitFor(() => button('Revert to here'), 'The page did not load the project and its chat')
  await frames(5)
}

async function startRevert() {
  button('Revert to here').click()
  await waitFor(() => button('Revert'), 'The revert was not offered for confirmation')
  revertRequest = null
  button('Revert').click()
  await waitFor(() => revertRequest, 'The revert request was not sent')
}

async function verifyReloadWhileRevertRuns() {
  await openPage()
  await startRevert()
  stored.push({
    id: 'event-0001',
    type: 'project_reverted',
    data: { project_id: projectId, run_id: 'run-a', prefill_input: revertedText },
  })
  await openPage({ draftWaiting: true })
  assert(composerText() === revertedText, 'After a reload during the revert the composer holds ' + JSON.stringify(composerText()))
  await openPage()
  assert(composerText() === '', 'A second reload restored the reverted text again: ' + JSON.stringify(composerText()))
}

async function verifyReloadFailsRevertRequest() {
  await openPage()
  await startRevert()
  revertRequest.reject(new TypeError('Load failed'))
  await waitFor(() => showsNotice('Revert error'), 'The failed revert request was not reported')
  olderRevertDraft = true
  await openPage({ draftWaiting: true })
  assert(
    composerText() === revertedText,
    'After a reload that failed the revert request the composer holds ' + JSON.stringify(composerText()),
  )
  olderRevertDraft = false
}

async function verifyAnsweredRevertIsNotRestored() {
  await openPage()
  await startRevert()
  revertRequest.resolve(new Response(JSON.stringify({ status: 'success' }), { headers: { 'Content-Type': 'application/json' } }))
  await waitFor(() => composerText() === revertedText, 'The finished revert did not put its text in the composer')
  await openPage()
  assert(composerText() === '', 'A reload after the revert finished restored its text again: ' + JSON.stringify(composerText()))
}

async function verifyRefusedRevertIsNotRestored() {
  await openPage()
  await startRevert()
  revertRequest.resolve(new Response('Revert refused', { status: 409 }))
  await waitFor(() => showsNotice('Revert failed'), 'The refused revert was not reported')
  await openPage()
  assert(composerText() === '', 'A reload after a refused revert restored its text: ' + JSON.stringify(composerText()))
}

async function verifyMessageGoesToTheRunTheChatShows() {
  await openPage()
  const composer = document.querySelector('textarea')
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(composer, 'Add a map')
  composer.dispatchEvent(new Event('input', { bubbles: true }))
  await waitFor(() => !document.querySelector('button[aria-label="Send message"]')?.disabled, 'Typing did not enable sending')
  sentMessage = null
  document.querySelector('button[aria-label="Send message"]').click()
  await waitFor(() => sentMessage, 'The chat did not send the message')
  assert(sentMessage.content === 'Add a map', 'The chat sent ' + JSON.stringify(sentMessage.content))
  assert(sentMessage.runId === 'run-a', 'The chat sent its message for run ' + JSON.stringify(sentMessage.runId))
}

async function verify() {
  sessionStorage.clear()
  await verifyReloadWhileRevertRuns()
  await verifyReloadFailsRevertRequest()
  await verifyAnsweredRevertIsNotRestored()
  await verifyRefusedRevertIsNotRestored()
  await verifyMessageGoesToTheRunTheChatShows()
  result.textContent = 'PASS: a reload while a chat revert runs puts the reverted message back in the composer once, also when the request fails as the page unloads or the project holds an older revert draft; a revert the server already answered is not restored; a sent message names the run the chat shows'
  result.style.color = '#86efac'
}

verify().catch((error) => {
  result.textContent = 'FAIL: ' + error.message
  result.style.color = '#fca5a5'
})
