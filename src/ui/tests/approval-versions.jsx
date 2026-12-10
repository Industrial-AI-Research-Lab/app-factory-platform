import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import ExecutionMonitor from '../src/pages/ExecutionMonitor'
import { AuthProvider } from '../src/hooks/useAuth'
import '../src/index.css'

const projectId = 'approval-versions'
const runId = 'run-a'
const encoder = new TextEncoder()
const result = document.getElementById('result')
const tasks = ['Count schools', 'Count kindergartens', 'Count clinics']
const messageStreams = new Set()
const eventStreams = new Set()
const decisions = []
let rows = []
let events = []
let summaryReads = 0

const plan = (count) => ({
  gate_node_id: 'gate_plan',
  refine_target_node_id: 'planning',
  interaction_schema: { type: 'plan_review', version: 1 },
  context_snapshot: { plan: { tasks: tasks.slice(0, count).map((description, index) => ({ task_id: `task_${index + 1}`, description })) } },
})
const row = (sequence, fields) => ({
  id: `m${sequence}`, sequence, project_id: projectId, run_id: runId,
  created_at: `2026-12-04T10:${String(sequence).padStart(2, '0')}:00Z`, ...fields,
})
const card = (sequence, data) => row(sequence, {
  type: 'approval', subtype: 'Review plan', status: 'pending',
  content: 'Please review the Review plan and approve or reject.', data,
})
const requested = (approval) => ({
  approval_id: approval.data.approval_id, project_id: projectId, run_id: runId, gate_type: approval.subtype, data: approval.data,
})
const frame = (type, data, id) => encoder.encode(`event: ${type}\ndata: ${JSON.stringify(data)}\n${id ? `id: ${id}\n` : ''}\n`)

function deliver(streams, value) {
  for (const controller of streams) {
    try {
      controller.enqueue(value)
    } catch {
      streams.delete(controller)
    }
  }
}

function announce(type, data) {
  const event = { id: `event-${String(events.length + 1).padStart(4, '0')}`, type, data }
  events.push(event)
  deliver(eventStreams, frame(type, data, event.id))
}

function reset() {
  rows = [row(1, { type: 'user', content: 'Plan a survey of schools' }), card(2, { approval_id: 'plan-v1', ...plan(1) })]
  events = []
  announce('approval_requested', requested(rows[1]))
}

function refineOnServer(feedback) {
  const previous = rows.find((message) => message.type === 'approval' && message.status === 'pending')
  const number = previous.data.version || 1
  const approvalId = `plan-v${number + 1}`
  const sequence = rows.at(-1).sequence + 1
  previous.status = 'superseded'
  previous.data = { ...previous.data, superseded_by_approval_id: approvalId, version: number }
  const asked = row(sequence, { type: 'user', content: feedback, metadata: { refine_feedback: true } })
  const successor = card(sequence + 1, {
    approval_id: approvalId, ...plan(number + 1), refined: true,
    supersedes_approval_id: previous.data.approval_id, version: number + 1,
  })
  rows.push(asked, successor)
  for (const message of [previous, asked, successor]) deliver(messageStreams, frame('message', message))
  announce('approval_given', {
    approval_id: previous.data.approval_id, status: 'superseded', project_id: projectId,
    gate_type: previous.subtype, superseded_by_approval_id: approvalId,
  })
  announce('approval_requested', requested(successor))
  return successor
}

function stream(options, frames, streams) {
  let source
  return new Response(new ReadableStream({
    start(controller) {
      source = controller
      streams.add(controller)
      options.signal?.addEventListener('abort', () => {
        streams.delete(controller)
        controller.error(new DOMException('Aborted', 'AbortError'))
      }, { once: true })
      frames.forEach((value) => controller.enqueue(value))
    },
    cancel() {
      streams.delete(source)
    },
  }), { headers: { 'Content-Type': 'text/event-stream' } })
}

function changedSince(url) {
  const after = Number(url.searchParams.get('after') || 0)
  const watched = url.searchParams.getAll('approval_ids')
  return rows.filter((message) => message.sequence > after || watched.includes(message.data?.approval_id))
}

const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
const refused = () => json({ detail: 'Approval is no longer pending' }, 409)

window.fetch = async (input, options = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, window.location.origin)
  const method = options.method || 'GET'
  const base = `/api/projects/${projectId}`
  if (method === 'POST' && url.pathname === `${base}/refine/plan`) {
    const body = JSON.parse(options.body)
    const target = rows.find((message) => message.data?.approval_id === body.approval_id)
    if (target?.status !== 'pending') return refused()
    const successor = refineOnServer(body.feedback)
    return json({ refined: true, response: 'Refined', updated_data: successor.data, approval_id: successor.data.approval_id, version: successor.data.version })
  }
  if (method === 'POST' && url.pathname.endsWith('/resolve')) {
    const body = JSON.parse(options.body)
    decisions.push({ path: url.pathname, body })
    const target = rows.find((message) => url.pathname.endsWith(`/approvals/${message.data?.approval_id}/resolve`))
    if (target?.status !== 'pending') return refused()
    target.status = body.approved ? 'approved' : 'rejected'
    deliver(messageStreams, frame('message', target))
    announce('approval_given', { approval_id: target.data.approval_id, status: target.status, project_id: projectId, gate_type: target.subtype })
    return json({ status: 'success', updated_data: target.data })
  }
  if (method !== 'GET') throw new Error('Unexpected request: ' + method + ' ' + url.pathname)
  if (url.pathname === `${base}/events`) {
    return stream(options, [...events.map((event) => frame(event.type, event.data, event.id)), frame('replay_complete', {})], eventStreams)
  }
  // Like the server, the stream replays on connect: the page opens it only after
  // its REST read, so a refine in between would otherwise never arrive.
  if (url.pathname === `${base}/messages/stream`) return stream(options, changedSince(url).map((message) => frame('message', message)), messageStreams)
  if (url.pathname === `${base}/messages`) return json({ messages: changedSince(url), latest_sequence: rows.at(-1).sequence, files: [] })
  if (url.pathname === base) {
    summaryReads += 1
    const pending = rows.filter((message) => message.type === 'approval' && message.status === 'pending')
    return json({
      project_id: projectId, title: 'School survey', created_at: '2026-12-04T09:59:00Z', current_run_id: runId,
      status: 'running', current_phase: 'planning', approval_mode: 'human',
      pending_approvals: pending.map((approval) => ({ ...requested(approval), type: approval.subtype, status: 'pending' })),
    })
  }
  if (url.pathname === `${base}/runs`) return json({ runs: [] })
  return json({})
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function waitFor(predicate, message) {
  const deadline = performance.now() + 8000
  while (!predicate()) {
    if (performance.now() > deadline) throw new Error(message)
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
}

const cardEl = (sequence) => document.querySelector(`[data-message-id="m${sequence}"]`)
const buttonIn = (element, label) => [...(element?.querySelectorAll('button') || [])].find((button) => button.textContent.trim() === label)
const openCards = () => [...document.querySelectorAll('[data-message-id]')].filter((element) => buttonIn(element, 'Approve & Continue'))
const conversationTab = () => [...document.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent.trim().startsWith('Conversation'))
const follows = (first, second) => Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)

function textNode(text) {
  const walker = document.createTreeWalker(document.getElementById('root'), NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) if (walker.currentNode.nodeValue.includes(text)) return walker.currentNode
  return null
}

function checkVersions(previous, current, feedback, number) {
  const older = cardEl(previous)
  const newer = cardEl(current)
  assert(older && newer, 'Both card versions must stay in the chat')
  assert(/Superseded:/.test(older.textContent), 'The replaced card does not say it was replaced: ' + older.textContent)
  assert(older.textContent.includes(`Version ${number}`), `The replaced card lost its number ${number}`)
  assert(/replaced by a newer version below/.test(older.textContent), 'The replaced card does not point to the newer version')
  for (const label of ['Approve & Continue', 'Reject', 'Request changes']) assert(!buttonIn(older, label), `The replaced card still offers "${label}"`)
  assert(!older.querySelector('textarea, input[type="checkbox"]'), 'The replaced card still takes input')
  assert(/Approval Required:/.test(newer.textContent), 'The newest card is not open: ' + newer.textContent)
  assert(newer.textContent.includes(`Version ${number + 1}`), `The newest card does not show number ${number + 1}`)
  assert(buttonIn(newer, 'Approve & Continue') && buttonIn(newer, 'Request changes'), 'The newest card does not offer its actions')
  const asked = textNode(feedback)
  assert(asked && follows(older, asked) && follows(asked, newer), 'The feedback does not sit between the two versions')
  const open = openCards()
  assert(open.length === 1 && open[0] === newer, `Exactly the newest card must be open, found ${open.length}`)
  for (const element of [older, newer]) {
    const badge = [...element.querySelectorAll('span')].find((span) => /^Version \d+$/.test(span.textContent))
    assert(badge, 'A version has no number badge')
    assert(badge.getBoundingClientRect().right <= element.getBoundingClientRect().right + 0.5, 'The version badge overflows its card')
  }
  assert(document.documentElement.scrollWidth <= window.innerWidth, `The page scrolls sideways: ${document.documentElement.scrollWidth} > ${window.innerWidth}`)
}

let root = null
async function openPage() {
  root?.unmount()
  const reads = summaryReads
  root = createRoot(document.getElementById('root'))
  root.render(
    <MemoryRouter initialEntries={[`/monitor/${projectId}`]}>
      <AuthProvider><ExecutionMonitor projectId={projectId} /></AuthProvider>
    </MemoryRouter>,
  )
  await waitFor(() => summaryReads > reads && conversationTab(), 'The page did not load the project')
  if (conversationTab().getAttribute('aria-selected') !== 'true') conversationTab().click()
  await waitFor(() => cardEl(2), 'The chat did not show the approval card')
}

function typeInto(field, value) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, value)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

async function refineFromTheCard() {
  await openPage()
  assert(!/Version \d/.test(cardEl(2).textContent), 'A card that was never refined shows a version')
  assert(openCards().length === 1, 'The first card is not the only open one')
  typeInto(cardEl(2).querySelector('textarea[placeholder="Requested changes"]'), 'Add kindergartens')
  await waitFor(() => buttonIn(cardEl(2), 'Request changes')?.disabled === false, 'Request changes did not enable')
  buttonIn(cardEl(2), 'Request changes').click()
  await waitFor(() => cardEl(4) && /Count kindergartens/.test(cardEl(4).textContent), 'The new version did not appear under the previous card')
  await waitFor(() => !buttonIn(cardEl(2), 'Approve & Continue'), 'The previous card kept its buttons')
  checkVersions(2, 4, 'Add kindergartens', 1)
  await openPage()
  await waitFor(() => cardEl(4), 'After a reload the new version is missing')
  checkVersions(2, 4, 'Add kindergartens', 1)
}

async function refineFromTheStream() {
  refineOnServer('Add clinics too')
  await waitFor(() => cardEl(6) && /Count clinics/.test(cardEl(6).textContent), 'The live stream did not add the third version')
  await waitFor(() => !buttonIn(cardEl(4), 'Approve & Continue'), 'The second version kept its buttons after a live refine')
  checkVersions(4, 6, 'Add clinics too', 2)
  const first = cardEl(2)
  assert(/Superseded:/.test(first.textContent) && first.textContent.includes('Version 1'), 'The first version changed after a later refine')
  assert(follows(first, cardEl(4)), 'The versions are out of order')
}

async function approveTheNewestVersion() {
  buttonIn(cardEl(6), 'Approve & Continue').click()
  await waitFor(() => /Approved:/.test(cardEl(6).textContent), 'Approving the newest version did not settle it')
  assert(decisions.length === 1 && decisions[0].path.endsWith('/approvals/plan-v3/resolve'), 'The decision did not go to the newest version: ' + JSON.stringify(decisions))
  assert(decisions[0].body.approved === true && decisions[0].body.expected_data.approval_id === 'plan-v3', 'The decision carried the wrong card')
  assert(openCards().length === 0, 'A decided project still offers a decision')
  assert(['m2', 'm4'].every((id) => /Superseded:/.test(document.querySelector(`[data-message-id="${id}"]`).textContent)), 'Approving the newest version changed the replaced ones')
  assert(document.documentElement.scrollWidth <= window.innerWidth, 'The page scrolls sideways after the decision')
}

async function verify() {
  sessionStorage.clear()
  reset()
  await refineFromTheCard()
  await refineFromTheStream()
  await approveTheNewestVersion()
  result.textContent = 'PASS: a refine adds the new card version under the previous one; replaced versions keep their content and number without actions; only the newest version stays open after a reload and after a live update; approving it resolves that version'
  result.style.color = '#86efac'
}

verify().catch((error) => {
  result.textContent = 'FAIL: ' + error.message
  result.style.color = '#fca5a5'
})
