import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import ProjectLaunchSummary from '../src/components/ProjectLaunchSummary'
import '../src/index.css'

const removed = 'Duck litellm/openai/test-model-removed'
const available = 'openrouter/openai/test-model'
const project = model_id => ({
  model_id, tenant_id: 'tenant', creator: { name: 'Test user' },
  created_at: '2026-11-01T10:00:00Z', status: 'running', approval_mode: 'human',
})

window.fetch = async input => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
  const id = decodeURIComponent(url.pathname.split('/models/')[1] || '')
  return new Response(JSON.stringify({ id }), { status: id === removed ? 404 : 200 })
}

createRoot(document.getElementById('root')).render(
  <MemoryRouter>
    <main className="space-y-4 p-4">
      <section id="removed"><ProjectLaunchSummary project={project(removed)} /></section>
      <section id="available"><ProjectLaunchSummary project={project(available)} /></section>
    </main>
  </MemoryRouter>,
)

const deadline = performance.now() + 5000
const check = () => {
  const missing = document.getElementById('removed')?.textContent || ''
  const present = document.getElementById('available')?.textContent || ''
  const result = document.getElementById('result')
  if (missing.includes(removed) && missing.includes('Unavailable') && present.includes(available) && !present.includes('Unavailable')) {
    result.textContent = document.documentElement.scrollWidth <= innerWidth
      ? 'PASS: saved model IDs remain visible and only the removed route is unavailable'
      : 'FAIL: model summary overflows the viewport'
  } else if (performance.now() > deadline) {
    result.textContent = 'FAIL: saved model availability did not appear'
  } else requestAnimationFrame(check)
}
requestAnimationFrame(check)
