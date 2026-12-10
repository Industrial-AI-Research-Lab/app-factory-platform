import { createRoot } from 'react-dom/client'
import BackendStatusBadge from '../src/components/BackendStatusBadge'
import '../src/index.css'

const status = new URLSearchParams(location.search).get('status') || 'up'
const expected = { up: 'Connected', down: 'Down', disabled: 'Disabled', missing: 'Down', legacy: 'Connected', prefer: 'Disabled' }[status]
const result = document.getElementById('result')
const root = document.getElementById('root')

window.fetch = async () => Response.json({
  api: { status: 'up' },
  mongodb: { status: 'up' },
  ...(status === 'missing' || status === 'legacy' ? {} : { sandbox: { provider: 'opensandbox', status: status === 'prefer' ? 'disabled' : status } }),
  ...(status === 'legacy' || status === 'prefer' ? { container_use: { provider: 'opensandbox', status: 'up' } } : {}),
})

const observer = new MutationObserver(() => {
  if (!root.textContent.includes('Container: ' + expected)) return
  observer.disconnect()
  result.textContent = 'PASS: sandbox health ' + status
})
observer.observe(root, { childList: true, subtree: true, characterData: true })
createRoot(root).render(<BackendStatusBadge />)
