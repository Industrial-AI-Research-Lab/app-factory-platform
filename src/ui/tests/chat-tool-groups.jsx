import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import ChatInterface from '../src/components/ChatInterface'
import '../src/index.css'

let records = [
  { id: 'first', sequence: 1, type: 'tool_call', data: { tool_call_id: 'first', name: 'read_file', arguments: { path: 'report.txt' } } },
  { id: 'second', sequence: 2, type: 'tool_call', data: { tool_call_id: 'second', name: 'run_tests' } },
  { id: 'result-first', sequence: 3, type: 'tool_result', status: 'error', data: { tool_call_id: 'first', result: 'File unavailable' } },
]
let stream
const originalFetch = window.fetch
window.fetch = async (input, options = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
  if (!url.pathname.startsWith('/api/')) return originalFetch(input, options)
  if (url.pathname.endsWith('/messages/stream')) {
    return new Response(new ReadableStream({
      start(controller) {
        stream = controller
        options.signal?.addEventListener('abort', () => controller.close(), { once: true })
      },
    }), { headers: { 'Content-Type': 'text/event-stream' } })
  }
  if (url.pathname.endsWith('/messages')) {
    return Response.json({ messages: records, latest_sequence: Math.max(...records.map(m => m.sequence), 0) })
  }
  throw new Error('Unexpected request: ' + url.pathname)
}
window.emitMessage = message => {
  const index = records.findIndex(record => record.id === message.id)
  if (index < 0) records = [...records, message]
  else records = records.map(record => record.id === message.id ? message : record)
  stream.enqueue(new TextEncoder().encode('event: message\ndata: ' + JSON.stringify(message) + '\n\n'))
}

function Fixture() {
  const [scope, setScope] = useState({ projectId: 'project-one', runId: 'run-one', reset: 0 })
  window.changeScope = patch => setScope(value => ({ ...value, ...patch }))
  return (
    <main className="h-screen bg-canvas text-ink">
      <ChatInterface
        projectId={scope.projectId}
        project={{ status: 'completed', current_run_id: scope.runId }}
        messageResetNonce={scope.reset}
      />
    </main>
  )
}
createRoot(document.getElementById('root')).render(<Fixture />)
