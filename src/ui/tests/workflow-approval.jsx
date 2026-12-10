import { useTranslation } from '../src/localization/useTranslation'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import ApprovalCardV2 from '../src/components/chat/ApprovalCardV2'
import AssistantMessage from '../src/components/chat/AssistantMessage'
import useProjectActions from '../src/hooks/useProjectActions'
import { useMessages } from '../src/hooks/useMessages'
import '../src/index.css'

const initial = {
  id: 'card', type: 'approval', status: 'pending', subtype: new URLSearchParams(location.search).get('label') || 'requirements', sequence: 2,
  data: { approval_id: 'abcdef', run_id: 'run', revision: 0, workflow_node_label: 'AppFactory review',
    next_steps: { approve: { node_id: 'next', label: 'Next phase' }, reject: { node_id: 'end', type: 'end' }, revise: { node_id: 'phase', label: 'Review' } },
    interaction_schema: { type: 'agent_result_review' }, agent_result: { output: 'Original result' } },
}
let stored = structuredClone(initial)
const streams = new Set()
window.latestSequence = 9
window.advanceCard = status => { stored = { ...stored, status, data: { ...stored.data, revision: stored.data.revision + 1 } } }
window.emitCard = () => streams.forEach(controller => controller.enqueue(new TextEncoder().encode(`event: message\ndata: ${JSON.stringify(stored)}\n\n`)))
window.endStreams = () => { streams.forEach(controller => controller.close()); streams.clear() }
window.initialHistory = new Promise(resolve => { window.releaseHistory = resolve })
window.requests = []
window.mode = 'success'
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
window.fetch = async (input, options = {}) => {
  const url = new URL(input, location.origin)
  const body = options.body ? JSON.parse(options.body) : null
  window.requests.push({ path: url.pathname, query: url.search, body })
  if (url.pathname.endsWith('/messages/stream')) {
    return new Response(new ReadableStream({ start(controller) {
      streams.add(controller)
      options.signal?.addEventListener('abort', () => { streams.delete(controller); controller.error(new DOMException('closed', 'AbortError')) })
    } }), { headers: { 'Content-Type': 'text/event-stream' } })
  }
  if (options.method === 'POST') {
    if (window.mode === 'network') throw new Error('Connection lost')
    if (window.mode === 'missing') return json({ detail: 'Approval not found' }, 404)
    if (body.expected_data?.revision !== stored.data.revision) return json({ detail: 'Stale approval' }, 409)
    if (url.pathname.endsWith('/refine') || url.pathname.includes('/refine/')) {
      if (window.mode === 'feedbackOnly') return json({ refined: false, updated_data: stored.data })
      if (window.mode === 'invalidUpdated') {
        stored = { ...stored, data: { ...stored.data, revision: stored.data.revision + 1 } }
        return json({ detail: 'Validator rejected result; authoritative card refreshed' }, 422)
      }
      if (window.mode === 'invalid') return json({ detail: 'Validator rejected result' }, 422)
      stored = { ...stored, data: { ...stored.data, revision: stored.data.revision + 1, agent_result: { output: 'Refined result' } } }
      return json({ status: 'success', updated_data: stored.data, revision: stored.data.revision })
    }
    stored = { ...stored, status: 'approved' }
    return json({ status: 'success' })
  }
  if (url.pathname.endsWith('/messages')) {
    if (new URLSearchParams(location.search).has('slow')) await window.initialHistory
    return json({ messages: [stored], latest_sequence: window.latestSequence, files: [] })
  }
  return json({ project_id: 'fixture', pending_approvals: [stored.data] })
}

export function Client({ id }) {
  const t = useTranslation()
  const feed = useMessages('fixture', { enableSSE: new URLSearchParams(location.search).has('stream') })
  const [project, setProject] = useState({})
  const [answers, setAnswers] = useState({})
  const actions = useProjectActions({ t, projectId: 'fixture', project, setProject, pendingApproval: feed.pendingApproval, setPendingApproval: () => {}, refreshMessages: feed.refetch })
  return <section aria-label={id} className="min-w-0 rounded-lg border border-hairline bg-paper p-4">
    <h2>{id}</h2>
    <output aria-label="History">{feed.isLoading ? 'loading' : 'loaded'}</output>
    <output aria-label="Cursor">{feed.lastSequence}</output>
    <button onClick={() => setAnswers({ Question: 'Answer' })}>Fill answers</button>
    {feed.messages.map(message => <ApprovalCardV2 key={message.id} message={message} projectId="fixture" reqAnswers={answers} setReqAnswers={setAnswers} refetchMessages={feed.refetch}
      onApprove={m => actions.handleApproval(true, m)} onReject={m => actions.handleApproval(false, m)} />)}
  </section>
}

createRoot(document.getElementById('root')).render(<main className="max-w-5xl mx-auto p-4 space-y-4">
  <AssistantMessage message={{ type: 'assistant', content: 'Saved result', data: { workflow_node_label: 'AppFactory phase', next_step: { node_id: 'gate', label: 'Review gate' } } }} />
  <div className="grid gap-4 md:grid-cols-2"><Client id="Client A" /><Client id="Client B" /></div>
</main>)
