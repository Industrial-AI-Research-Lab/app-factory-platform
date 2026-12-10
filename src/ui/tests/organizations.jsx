import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import AppShell from '../src/components/AppShell'
import { AuthProvider } from '../src/hooks/useAuth'
import { PreferencesProvider } from '../src/preferences/PreferencesProvider'
import TenantManagement from '../src/pages/TenantManagement'
import { installOrganizationsBackend } from './organizations.backend.js'
import { checkAssistantToggle, runOrganizationChecks } from './organizations.checks.js'
import { checkPluginValidationAcrossLocales } from './organizations.plugins.js'
import { waitFor } from './tenant-llm.checks.js'
import '../src/index.css'

installOrganizationsBackend()
const params = new URLSearchParams(location.search)
Object.defineProperty(navigator, 'languages', { configurable: true, value: [params.get('locale') || 'ru'] })
const page = <TenantManagement />
createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={['/configurations/tenants']}><AuthProvider><PreferencesProvider>{params.has('shell') ? <Routes><Route element={<AppShell />}><Route path="/configurations/tenants" element={page} /></Route></Routes> : page}</PreferencesProvider></AuthProvider></MemoryRouter>)
const output = document.getElementById('result')
if (params.has('show')) {
  output.hidden = true
  if (params.get('show') === 'details' || params.get('show') === 'settingsError') waitFor(() => document.querySelector('[data-tenant-id="acme"]')).then(card => card.click())
  if (params.get('show') === 'create') waitFor(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Создать организацию')).then(button => button.click())
} else {
  const run = params.has('assistantToggle') ? checkAssistantToggle
    : params.has('pluginValidation') ? checkPluginValidationAcrossLocales : runOrganizationChecks
  run().then(() => { output.textContent = 'PASS: organizations checks' }).catch(error => { output.textContent = `FAIL: ${error.message}` })
}
