import { createRoot } from 'react-dom/client'
import { AuthProvider } from '../src/hooks/useAuth'
import TenantSettings from '../src/pages/TenantSettings'
import TenantManagement from '../src/pages/TenantManagement'
import Settings from '../src/pages/Settings'
import { installBackend, params } from './tenant-llm.backend.js'
import { runChecks, waitFor } from './tenant-llm.checks.js'
import '../src/index.css'

installBackend()
createRoot(document.getElementById('root')).render(
  <AuthProvider>{params.has('general') ? <Settings /> : params.has('root') ? <TenantManagement /> : <TenantSettings />}</AuthProvider>,
)
const output = document.getElementById('result')
if (params.has('show')) output.hidden = true
if (!params.has('show')) {
  runChecks().then(() => { output.textContent = 'PASS: tenant LLM gateway checks' }).catch(error => { output.textContent = `FAIL: ${error.message}` })
} else if (params.has('root')) {
  waitFor(() => document.querySelector('button[title="Tenant settings"]')).then(button => button.click())
}
