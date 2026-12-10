import {useCallback, useState} from 'react'
import {createRoot} from 'react-dom/client'
import ApprovalCardV2 from '../src/components/chat/ApprovalCardV2'
import {ontology} from '../src/components/chat/ontology/ontologyFixture.mjs'
import '../src/index.css'
const original = ontology(), refined = ontology()
refined.version = '1.0.1'; refined.base_version = '1.0.0'
refined.observation_types[0].condition_properties[0].required = false
const bytes = d => new TextEncoder().encode(JSON.stringify(d))
const digest = async d => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(d))), b => b.toString(16).padStart(2, '0')).join('')
const references = await Promise.all([original, refined].map(async (d, i) => ({attachment_id: 'ontology-' + i, filename: 'ontology.json', ontology_id: d.ontology_id, version: d.version, base_version: d.base_version, sha256: await digest(d)})))
let message = {status: 'pending', run_id: 'run-test', data: {approval_id: 'approval-test', gate_node_id: 'approve_ontology',
  gate_label: 'Review ontology', ontology_history: [references[0]], context_snapshot: {custom: {ontology_result: {ontology: references[1]}}}}}
if (new URLSearchParams(location.search).has('manifest')) {
  message = {status: 'pending', run_id: 'run-test', data: {approval_id: 'approval-test', gate_node_id: 'approve_manifest',
    context_snapshot: {custom: {user_prompt: 'Построить онтологию по документам', project_attachments: [
      {id: 'source-a', filename: 'matrix-acidizing.jsonl', size_bytes: 120, content_type: 'application/jsonl'},
      {id: 'source-b', filename: 'polymeric-surfactants.jsonl', size_bytes: 240, content_type: 'application/jsonl'},
      {id: 'source-c', filename: 'surfactants-reference.jsonl', size_bytes: 360, content_type: 'application/jsonl'},
    ]}}}}
}
window.reviewRequests = []
const originalFetch = window.fetch
window.fetch = async (input, options) => {
  const url = String(input)
  if (!url.startsWith('/api/')) return originalFetch(input, options)
  if (window.failReview && (options?.method === 'POST' || window.reviewFailed)) {window.reviewFailed = true; throw new TypeError('network unavailable')}
  window.reviewRequests.push({url, method: options?.method || 'GET', body: options?.body})
  if (url.includes('pending-approval')) return Response.json({pending_approval: message})
  if (url.includes('/attachments/ontology-')) return new Response(bytes(url.includes('ontology-0') ? original : refined))
  if (url.includes('/attachments/source-')) return new Response('fixture document')
  if (options?.method === 'POST') {message = {...message, status: 'approved'}; window.streamReplace?.(message); return Response.json({status: 'success'})}
  return Response.json({})
}
function App() {
  const [current, setCurrent] = useState(message)
  const refresh = useCallback(() => {window.reviewRefreshCount = (window.reviewRefreshCount || 0) + 1; setCurrent(message)}, [])
  window.streamReplace = setCurrent
  window.replaceReview = () => {message = {...message, data: {...message.data, changed: true}}}
  return <main className="min-h-screen bg-canvas text-ink p-6"><div className="max-w-4xl mx-auto">
    <ApprovalCardV2 message={current} projectId="project-test" refetchMessages={refresh}/>
  </div></main>
}
createRoot(document.getElementById('root')).render(<App/>)
