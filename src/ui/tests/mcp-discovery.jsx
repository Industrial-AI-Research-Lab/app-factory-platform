import { useLayoutEffect } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import McpZipImportPanel from '../src/components/mcp/McpZipImportPanel'
import useMcpCursorJson from '../src/hooks/useMcpCursorJson'
import useMcpDiscoverImport from '../src/hooks/useMcpDiscoverImport'
import useMcpZipBuild from '../src/hooks/useMcpZipBuild'

const requests = []
const batches = []
const cursorSaves = []
const toasts = []
const zip = {
  server_id: 'archive',
  image: 'test/zip:1',
  mode: 'streamable-http',
  container_port: 9080,
  path: '/tools',
}
let discovery
let zipWizard
let zipDiscovery

window.addEventListener('app-notify', event => toasts.push(event.detail.title))
window.fetch = (input, options = {}) => {
  const { pathname } = new URL(input, location.origin)
  if (pathname.endsWith('/mcp-servers/discover')) {
    return new Promise(resolve => requests.push({ payload: JSON.parse(options.body), resolve }))
  }
  if (pathname.endsWith('/mcp-tools/batch')) {
    const batch = JSON.parse(options.body)
    batches.push(batch)
    return Promise.resolve(Response.json({ created_count: batch.tools.length }, { status: 201 }))
  }
  if (pathname.endsWith('/mcp-servers/cursor-json')) {
    const payload = options.body ? JSON.parse(options.body) : { cursor_json: '{"mcpServers": {}}' }
    if (options.body) cursorSaves.push(JSON.parse(payload.cursor_json))
    return Promise.resolve(Response.json(payload))
  }
  if (pathname.endsWith('/mcp-built-images/')) {
    return Promise.resolve(Response.json({ images: [] }))
  }
  if (pathname.endsWith('/mcp-packages/upload')) {
    return Promise.resolve(Response.json({ upload_id: 'archive', server_id: zip.server_id }))
  }
  if (pathname.endsWith('/mcp-packages/archive/analyze')) {
    return Promise.resolve(Response.json({
      server_id: zip.server_id,
      candidates: [{ relative_path: 'Dockerfile', suggested_container_port: 8080 }],
    }))
  }
  if (pathname.endsWith('/mcp-packages/archive/build')) {
    return Promise.resolve(Response.json({ job_id: 'archive-build' }))
  }
  if (pathname.endsWith('/mcp-packages/archive/build-status')) {
    return Promise.resolve(Response.json({ status: 'ready', image_tag: zip.image, discover_tool_count: 1 }))
  }
  throw new Error(`Unexpected request ${pathname}`)
}

function Harness() {
  const cursorJson = useMcpCursorJson()
  const state = useMcpDiscoverImport({ cursorJson, onToolsChanged: () => {} })
  const wizard = useMcpZipBuild({
    onWizardReset: state.resetZipDiscoverSession,
    onSyncDiscoverFromZip: state.applyZipPackageToDiscoverForm,
  })
  useLayoutEffect(() => {
    discovery = state
    zipWizard = wizard
  })
  return (
    <McpZipImportPanel
      zip={wizard}
      discover={state}
      onContinueFromZip={(payload, imageTag) => { zipDiscovery = state.discoverAfterZipImport(payload, imageTag) }}
    />
  )
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function editForm(fields) {
  flushSync(() => discovery.setDiscoverForm(form => ({ ...form, ...fields })))
}

function startDiscovery(start = () => discovery.discoverExternalTools()) {
  const count = requests.length
  let completed
  flushSync(() => { completed = start() })
  assert(requests.length === count + 1, 'Expected one discover request')
  return { ...requests[count], completed }
}

function afterRender() {
  return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
}

async function finishDiscovery(request, name, status = 200) {
  const body = status === 200 ? { tools: [{ name }] } : { detail: 'Discovery was rejected' }
  request.resolve(Response.json(body, { status }))
  await request.completed
  await afterRender()
}

function button(text) {
  return [...document.querySelectorAll('button')].find(element => element.textContent.trim() === text)
}

function changeZipField(label, value) {
  const field = [...document.querySelectorAll('label')]
    .find(element => element.firstElementChild?.textContent === label)?.control
  assert(field && !field.disabled, `Expected an editable ZIP field named "${label}"`)
  const { set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')
  const event = field instanceof HTMLSelectElement ? 'change' : 'input'
  flushSync(() => {
    set.call(field, value)
    field.dispatchEvent(new Event(event, { bubbles: true }))
  })
}

function startZipDiscovery() {
  return startDiscovery(() => {
    button('Continue to Add and Configure')?.click()
    return zipDiscovery
  })
}

function loadPythonPreset() {
  flushSync(() => discovery.setMcpParseRaw(JSON.stringify({
    mcpServers: { search: { command: 'python3', args: ['-m', 'server'] } },
  })))
  flushSync(() => discovery.parseCursorPresetJson())
  editForm({ image: 'test/search:1' })
}

async function clearingImageBlocksImport() {
  loadPythonPreset()
  await finishDiscovery(startDiscovery(), 'search_tool')
  assert(discovery.discoveredTools[0]?.name === 'search_tool', 'Expected the discovered Python server tool')

  editForm({ image: ' \t ' })
  assert(discovery.discoveredTools.length === 0, 'Changing the Docker image left stale tools visible')
  await discovery.importDiscoveredTools()
  assert(batches.length === 0, 'Import submitted a batch with stale tools')

  const rejected = startDiscovery()
  assert(rejected.payload.image === null && rejected.payload.command === 'python3', 'Discovery must validate the original command')
  await finishDiscovery(rejected, '', 400)
  assert(discovery.discoveredTools.length === 0, 'Rejected discovery restored stale tools')
}

async function sameSettingsFailureClearsResults() {
  editForm({ image: 'test/search:1' })
  await finishDiscovery(startDiscovery(), 'search_tool')
  const retry = startDiscovery()
  assert(discovery.discoveredTools.length === 0, 'Pending discovery left the previous tools visible')
  await finishDiscovery(retry, '', 400)
  assert(discovery.discoveredTools.length === 0, 'Failed retry kept tools for the same settings')
}

async function editedRequestCannotPublishTools() {
  const pending = startDiscovery()
  editForm({ docker_cmd_args_raw: '--new-settings' })
  await finishDiscovery(pending, 'superseded_tool')
  assert(discovery.discoveredTools.length === 0, 'Late response published tools after a connection edit')
  editForm({ docker_cmd_args_raw: '' })
  assert(discovery.discoveredTools.length === 0, 'Returning to old settings restored the superseded discovery')
}

async function laterZipDiscoveryWins() {
  const manual = startDiscovery()
  const latest = startDiscovery(() => discovery.discoverAfterZipImport(zip))
  await finishDiscovery(manual, 'manual_tool')
  assert(discovery.discovering, 'Earlier request ended the ZIP discovery loading state')
  assert(discovery.discoveredTools.length === 0, 'Earlier request published tools during ZIP discovery')
  await finishDiscovery(latest, 'zip_tool')
  assert(discovery.discoveredTools[0]?.name === 'zip_tool', 'Expected tools from the ZIP request')
  assert(discovery.matchesZipDiscovery(zip), 'ZIP tools did not match the connection shown in the wizard')
  assert(!discovery.matchesZipDiscovery({ ...zip, path: '/different' }), 'Changed ZIP path still matched the old tools')
}

async function resetSupersedesZipDiscovery() {
  const pending = startDiscovery(() => discovery.discoverAfterZipImport(zip))
  const toastCount = toasts.length
  flushSync(() => discovery.resetZipDiscoverSession())
  await finishDiscovery(pending, 'reset_tool')
  assert(discovery.discoveredTools.length === 0 && !discovery.discovering, 'Reset ZIP session displayed its late response')
  assert(toasts.length === toastCount, 'Reset ZIP session displayed a late discovery notification')
}

async function manualDiscoveryDoesNotOpenZipImport() {
  flushSync(() => discovery.setDiscoveryConnectMode('docker'))
  editForm({ ...zip, timeout_seconds: 120 })
  await finishDiscovery(startDiscovery(), 'manual_tool')
  assert(discovery.discoveredTools[0]?.name === 'manual_tool', 'Expected tools from manual discovery')
  assert(!discovery.matchesZipDiscovery(zip), 'Manual discovery made its tools available in the ZIP wizard')
}

async function buildZipWizard() {
  await zipWizard.handleFileSelected(new File(['archive'], 'archive.zip'))
  await afterRender()
  changeZipField('Mode (required)', 'stdio')
  await zipWizard.startBuild()
  await afterRender()
}

async function changingZipFieldSuppressesPendingResponse(label, value, original, status) {
  const pending = startZipDiscovery()
  assert(button('Import Selected')?.disabled, 'Expected pending ZIP discovery')
  const toastCount = toasts.length
  changeZipField(label, value)
  await finishDiscovery(pending, 'obsolete_zip_tool', status)
  assert(toasts.length === toastCount, `Changing "${label}" to "${value}" displayed a late discovery notification`)
  assert(!button('Import Selected'), 'The edited ZIP connection offered an import')
  assert(discovery.discoverForm.image === zip.image, 'Changing ZIP settings cleared the Add & Configure form')
  changeZipField(label, original)
  assert(!button('Import Selected'), 'Restoring the ZIP settings exposed the obsolete response')
}

async function equivalentZipEditsPreserveDiscovery() {
  const pending = startZipDiscovery()
  changeZipField('Mode (required)', '')
  changeZipField('Mode (required)', 'streamable-http')
  changeZipField('Container listen port (required)', '08080')
  changeZipField('HTTP path (required)', ' /mcp ')
  assert(button('Import Selected')?.disabled, 'Equivalent ZIP edits ended discovery')
  await finishDiscovery(pending, 'verified_zip_tool')
  assert(button('Import Selected')?.disabled === false, 'Equivalent ZIP edits discarded the discovered tools')
  changeZipField('HTTP path (required)', '/other')
  assert(!button('Import Selected'), 'Edited ZIP settings showed tools for the old connection')
  changeZipField('HTTP path (required)', '/mcp')
  assert(button('Import Selected')?.disabled === false, 'Restoring the ZIP path discarded a matching completed result')
}

async function zipEditsLeaveManualDiscoveryPending() {
  const manual = startDiscovery()
  changeZipField('HTTP path (required)', '/other')
  await finishDiscovery(manual, 'manual_tool')
  assert(discovery.discoveredTools[0]?.name === 'manual_tool', 'ZIP edits canceled manual discovery for the copied form')
}

async function reapplyingPresetSupersedesPendingDiscovery() {
  const preset = JSON.stringify({ mcpServers: { search: { image: 'test/search:1' } } })
  flushSync(() => discovery.setMcpParseRaw(preset))
  flushSync(() => discovery.parseCursorPresetJson())
  const pending = startDiscovery()
  flushSync(() => discovery.parseCursorPresetJson())
  await finishDiscovery(pending, 'superseded_tool')
  assert(discovery.discoveredTools.length === 0, 'Reapplying the preset displayed its earlier response')
}

async function lifecycleEditsPreserveVerifiedImport() {
  loadPythonPreset()
  editForm({ endpoint: 'https://example.test/hidden' })
  await finishDiscovery(startDiscovery(), 'search_tool')
  editForm({ image: ' test/search:1 ', mcp_runtime_scope: 'tenant', mcp_idle_timeout: '-1', mcp_on_project_complete: 'stop_only' })
  assert(discovery.discoveredTools[0]?.name === 'search_tool', 'Lifecycle edits discarded tools for the same connection')
  await discovery.importDiscoveredTools()
  const batch = batches[0]
  const runtime = batch?.metadata.external_mcp
  assert(batches.length === 1 && batch.tools[0].name === 'search_tool', 'Expected the verified tool in the import batch')
  assert(runtime.image === 'test/search:1' && runtime.endpoint === '' && !runtime.command, 'Batch used settings outside the successful discovery')
  assert(runtime.runtime_scope === 'tenant' && runtime.idle_timeout_seconds === -1 && runtime.on_project_complete === 'stop_only', 'Batch omitted current lifecycle settings')
}

async function switchingPresetToRemoteUsesTheEnteredEndpoint() {
  loadPythonPreset()
  const endpoint = 'https://example.test/mcp'
  flushSync(() => discovery.setDiscoveryConnectMode('remote'))
  editForm({ endpoint, docker_env_vars_raw: 'LOG_LEVEL=info', docker_cmd_args_raw: '--stdio' })

  const inactiveFields = ['image', 'command', 'command_args', 'command_env', 'docker_env_vars', 'docker_cmd_args']
  const request = startDiscovery()
  assert(request.payload.endpoint === endpoint && request.payload.mode === 'http', 'Remote discovery did not use the entered HTTP endpoint')
  assert(inactiveFields.every(key => !(key in request.payload)), 'Remote discovery sent hidden launch settings')
  await finishDiscovery(request, 'remote_tool')

  const count = batches.length
  await discovery.importDiscoveredTools()
  const runtime = batches.at(-1)?.metadata.external_mcp
  assert(batches.length === count + 1 && runtime?.endpoint === endpoint && runtime.mode === 'http', 'Remote import did not save the verified HTTP connection')
  assert(inactiveFields.every(key => !(key in runtime)), 'Remote import saved hidden launch settings')
  const entry = cursorSaves.at(-1)?.mcpServers.search
  assert(entry?.url === endpoint && entry.transport === 'http', 'Cursor JSON did not use the verified HTTP connection')
}

async function verify() {
  const root = createRoot(document.getElementById('root'))
  flushSync(() => root.render(<Harness />))
  try {
    await clearingImageBlocksImport()
    await sameSettingsFailureClearsResults()
    await editedRequestCannotPublishTools()
    await laterZipDiscoveryWins()
    await resetSupersedesZipDiscovery()
    await manualDiscoveryDoesNotOpenZipImport()
    await buildZipWizard()
    await changingZipFieldSuppressesPendingResponse('Mode (required)', 'streamable-http', 'stdio', 200)
    await changingZipFieldSuppressesPendingResponse('Mode (required)', '', 'stdio', 200)
    changeZipField('Mode (required)', 'streamable-http')
    await changingZipFieldSuppressesPendingResponse('Container listen port (required)', '9080', '8080', 200)
    await changingZipFieldSuppressesPendingResponse('HTTP path (required)', '/other', '/mcp', 400)
    await equivalentZipEditsPreserveDiscovery()
    await zipEditsLeaveManualDiscoveryPending()
    await reapplyingPresetSupersedesPendingDiscovery()
    await lifecycleEditsPreserveVerifiedImport()
    await switchingPresetToRemoteUsesTheEnteredEndpoint()
  } finally {
    root.unmount()
  }
}

const result = document.getElementById('result')
verify().then(() => { result.textContent = 'PASS' }).catch(error => {
  result.textContent = `FAIL: ${error.message}`
  console.error(error)
})
