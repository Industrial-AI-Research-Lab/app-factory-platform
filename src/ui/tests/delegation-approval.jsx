import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import ExecutionMonitor from '../src/pages/ExecutionMonitor'
import { AuthProvider } from '../src/hooks/useAuth'
import '../src/index.css'

const projectId = 'delegation-fixture'
let approval = { approval_id: 'abcdef', run_id: 'run-a', gate_type: 'delegation', revision: 0,
  data: { delegation_gate: true, delegation: { child_agent: 'reviewer', output: 'Original delegated result' } } }
let resolved = false
let cancelled = false
const withSibling = new URLSearchParams(location.search).has('sibling')
let sibling = { approval_id: 'ghijkl', run_id: 'run-a', gate_type: 'delegation', revision: 0,
  data: { delegation_gate: true, delegation: { child_agent: 'sibling-reviewer', output: 'Sibling original result' } } }
let siblingResolved = false
const staleSummaryApproval = structuredClone(approval)
window.mode = 'refused'
window.posts = []
window.summaryReads = 0
window.failSummary = false
window.storedAvailable = !new URLSearchParams(location.search).has('ephemeral')
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
const stream = (signal, frames) => new Response(new ReadableStream({ start(controller) {
  signal?.addEventListener('abort', () => controller.error(new DOMException('closed', 'AbortError')))
  frames.forEach(frame => controller.enqueue(new TextEncoder().encode(frame)))
} }), { headers: { 'Content-Type': 'text/event-stream' } })

window.fetch = async (input, options = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
  if (options.method === 'POST' && url.pathname.endsWith('/resolve')) {
    window.posts.push(JSON.parse(options.body))
    if (window.mode === 'cancelSibling') {
      cancelled = true
      sibling = { ...sibling, revision: 1, data: { ...sibling.data, delegation: { ...sibling.data.delegation, output: 'Sibling updated result' } } }
      return json({ detail: 'Approval cancelled' }, 404)
    }
    if (window.mode === 'stale') {
      approval = { ...approval, revision: 1, data: { ...approval.data, delegation: { ...approval.data.delegation, output: 'Updated delegated result' } } }
      return json({ detail: 'Stale approval' }, 409)
    }
    if (window.mode === 'unknown') throw new Error('Connection lost')
    if (window.mode === 'unknownResolved') { resolved = true; throw new Error('Acknowledgement lost') }
    if (window.mode === 'refused') return json({ detail: 'Approval not found' }, 404)
    if (url.pathname.includes('/ghijkl/')) siblingResolved = true
    else resolved = true
    return json({ status: 'success' })
  }
  if (url.pathname.endsWith('/events')) return stream(options.signal, [
    `event: approval_requested\ndata: ${JSON.stringify({ ...approval, project_id: projectId })}\nid: event-0001\n\n`,
    ...(withSibling ? [`event: approval_requested\ndata: ${JSON.stringify({ ...sibling, project_id: projectId })}\nid: event-0002\n\n`] : []),
    'event: replay_complete\ndata: {}\n\n',
  ])
  if (url.pathname.endsWith('/messages/stream')) return stream(options.signal, [])
  if (url.pathname === `/api/projects/${projectId}`) {
    window.summaryReads += 1
    if (window.failSummary) return json({ detail: 'Unavailable' }, 503)
    return json({ project_id: projectId, title: 'Delegation fixture', status: 'running', current_run_id: 'run-a', current_phase: 'planning',
      created_at: '2026-11-03T10:00:00Z', pending_approvals: window.storedAvailable ? [staleSummaryApproval] : (resolved ? [] : [approval]) })
  }
  if (url.pathname.endsWith('/messages')) {
    if (url.searchParams.has('approval_ids') && window.failSummary) return json({ detail: 'Unavailable' }, 503)
    return json({ messages: window.storedAvailable && url.searchParams.has('approval_ids') ? [{ id: 'stored-card', type: 'approval', subtype: 'delegation', run_id: 'run-a', status: cancelled ? 'cancelled' : resolved ? 'approved' : 'pending',
      data: { ...approval.data, approval_id: approval.approval_id, revision: approval.revision, persisted: true } },
    ...(withSibling ? [{ id: 'sibling-card', type: 'approval', subtype: 'delegation', run_id: 'run-a', status: siblingResolved ? 'approved' : 'pending',
      data: { ...sibling.data, approval_id: sibling.approval_id, revision: sibling.revision, persisted: true } }] : [])] : [], latest_sequence: 0, files: [] })
  }
  if (url.pathname.endsWith('/runs')) return json({ runs: [] })
  return json({})
}

createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={[`/monitor/${projectId}`]}><AuthProvider><ExecutionMonitor projectId={projectId} /></AuthProvider></MemoryRouter>)
