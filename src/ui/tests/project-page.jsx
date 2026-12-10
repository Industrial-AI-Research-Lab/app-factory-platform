import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import ExecutionMonitor from '../src/pages/ExecutionMonitor'
import { AuthProvider } from '../src/hooks/useAuth'
import { PreferencesProvider, usePreferences } from '../src/preferences/PreferencesProvider'
import { palette, darkPalette, warmPalette } from '../src/theme/palette'
import { verifyPreviewPalettes } from './project-preview.checks'
import '../src/index.css'

const projectId = 'project-1'
// A .localhost host resolves to this machine, so the preview frame never leaves it.
const appHost = 'app-1.localhost'
const appUrl = `https://${appHost}/`
const appearances = { dark: darkPalette, warm: warmPalette, light: palette }
const surfaces = role => Object.fromEntries(Object.entries(appearances).map(([name, colors]) => [name, colors[role]]))
const longRequest = Array.from({ length: 8 }, (_, index) => `Line ${index + 1} of a long request about school places in the district.`).join('\n')
const longPath = 'outputs/blocksnet/accessibility/school_places_by_block_and_walking_time_2026-10-01_final_version.geojson'
const sandboxPaths = ['summary.md', 'outputs/candidate_sites_ranked_by_walking_time.geojson', longPath]
const tasks = [
  { task_id: 't1', description: 'Collect the district boundaries' },
  { task_id: 't2', description: 'Count school places per block' },
  { task_id: 't3', description: 'Rank candidate sites' },
]
const at = '2026-10-14T01:02:00Z'
const sandboxFile = (path, size) => ({ path, type: 'file', size, modified_at: at, readable: true })
const sandboxFolder = (path) => ({ path, type: 'directory', size: 4096, modified_at: at, readable: true })
const userMessage = (content) => ({ id: 'm1', type: 'user', content, sequence: 1, timestamp: at })
const answerMessage = (content) => ({ id: 'm2', type: 'assistant', content, sequence: 2, timestamp: at })

const SCENARIOS = {
  deployed: {
    project: {
      status: 'completed',
      title: 'AppFactory school places',
      user_prompt: longRequest,
      deploy_status: 'succeeded',
      deployments: [{ deployment_id: 'd1', status: 'succeeded', ingress_host: appHost }],
      artifacts: [
        { path: longPath, type: 'geojson', content: '{"type":"FeatureCollection","features":[]}', size_bytes: 1200 },
        { path: 'summary.md', type: 'markdown', content: '# Summary', size_bytes: 9 },
        { path: 'outputs/candidate_sites_ranked_by_walking_time.geojson', type: 'geojson', content: null, size_bytes: 1003520, spilled: true },
      ],
      user_attachments: [{
        id: 'att-1',
        filename: 'district_boundaries_with_a_very_long_descriptive_name_2026.geojson',
        path: 'uploads/district_boundaries.geojson',
        size_bytes: 4096,
        content_type: 'application/geo+json',
        source: 'user',
        download_url: `/api/projects/${projectId}/attachments/att-1/download`,
      }],
      plan: { tasks },
    },
    sandbox: {
      state: 'running',
      entries: [
        sandboxFolder('outputs'),
        sandboxFile(sandboxPaths[0], 9),
        sandboxFolder('outputs/blocksnet'),
        sandboxFile(sandboxPaths[1], 1003520),
        sandboxFolder('outputs/blocksnet/accessibility'),
        sandboxFile(sandboxPaths[2], 1200),
      ],
      truncated: false,
      limit: 5000,
    },
    messages: [userMessage(longRequest), answerMessage('The district is short of 1,240 school places.')],
    refs: [{
      ref_id: 'ref-1',
      tool_id: 'blocksnet_accessibility_matrix_export_tool_with_a_long_name',
      agent_id: 'urban-agent',
      size_bytes: 52428800,
      content_type: 'application/json',
      created_at: at,
      data_copy: { format: 'geojson' },
    }],
  },
  running: {
    project: { status: 'running', current_phase: 'execution', user_prompt: 'Build a todo app', plan: { tasks } },
    messages: [userMessage('Build a todo app')],
  },
  noAnswer: {
    project: {
      status: 'completed',
      user_prompt: 'Export the tables',
      // Records of generated files are not what the Files tab lists, so the band does not count them.
      artifacts: [
        { path: 'tables/places.csv', type: 'csv', content: 'block,places', size_bytes: 12 },
        { path: 'tables/sites.csv', type: 'csv', content: 'site,score', size_bytes: 10 },
      ],
      user_attachments: [{
        id: 'att-2',
        filename: 'tables.zip',
        path: 'agent_attachments/tables.zip',
        size_bytes: 22,
        content_type: 'application/zip',
        source: 'agent',
        download_url: `/projects/${projectId}/attachments/att-2`,
      }],
    },
    messages: [userMessage('Export the tables')],
  },
  noFiles: {
    project: { status: 'completed', user_prompt: 'Check the tables' },
    messages: [userMessage('Check the tables')],
  },
  failedDeploy: {
    project: {
      status: 'completed',
      user_prompt: 'Deploy the app',
      deploy_status: 'failed',
      deployments: [{ deployment_id: 'd2', status: 'failed', ingress_host: appHost }],
    },
    messages: [userMessage('Deploy the app'), answerMessage('The deploy failed.')],
  },
}

const encoder = new TextEncoder()
const result = document.getElementById('result')
const params = new URLSearchParams(window.location.search)
Object.defineProperty(navigator, 'languages', { configurable: true, value: ['en-US'] })
let scenario = SCENARIOS.deployed
let summaryReads = 0

function heldOpenStream(options, frames) {
  const stream = new ReadableStream({
    start(controller) {
      options.signal?.addEventListener(
        'abort',
        () => controller.error(new DOMException('Aborted', 'AbortError')),
        { once: true },
      )
      frames.forEach((frame) => controller.enqueue(encoder.encode(frame)))
    },
  })
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } })
}

window.fetch = async (input, options = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, window.location.origin)
  const method = options.method || 'GET'
  if (method !== 'GET') throw new Error('Unexpected request: ' + method + ' ' + url.pathname)
  if (url.pathname === `/api/projects/${projectId}/events`) return heldOpenStream(options, ['event: replay_complete\ndata: {}\n\n'])
  if (url.pathname === `/api/projects/${projectId}/messages/stream`) return heldOpenStream(options, [])
  let value = {}
  if (url.pathname === `/api/projects/${projectId}`) {
    summaryReads += 1
    value = {
      project_id: projectId,
      title: 'School places',
      created_at: at,
      finished_at: '2026-10-14T01:21:00Z',
      current_run_id: 'run-a',
      pending_approvals: [],
      metadata: {},
      ...scenario.project,
    }
  } else if (url.pathname === `/api/projects/${projectId}/runs`) value = { runs: [] }
  else if (url.pathname === `/api/projects/${projectId}/archive`) value = { refs: scenario.refs || [] }
  else if (url.pathname === `/api/projects/${projectId}/workspace/files`) value = scenario.sandbox || { state: 'none', entries: [], truncated: false, limit: 5000 }
  else if (url.pathname === `/api/projects/${projectId}/messages`) value = { messages: scenario.messages, latest_sequence: scenario.messages.length }
  return new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } })
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function waitFor(predicate, message) {
  const deadline = performance.now() + 6000
  while (!predicate()) {
    if (performance.now() > deadline) throw new Error(message)
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
}

const frames = (count) => new Promise((resolve) => {
  const step = (left) => (left ? requestAnimationFrame(() => step(left - 1)) : resolve())
  step(count)
})

const band = () => document.querySelector('section[aria-labelledby]')
const header = () => document.querySelector('header')
const mainTabs = () => [...(document.querySelector('[role="tablist"]')?.querySelectorAll('[role="tab"]') || [])]
const tab = (label) => mainTabs().find((element) => element.textContent.trim().startsWith(label))
const panel = () => document.querySelector('[role="tabpanel"]')
const buttonIn = (scope, label) => [...(scope?.querySelectorAll('button') || [])].find((element) => element.textContent.trim() === label)
const filesLink = () => [...(band()?.querySelectorAll('button') || [])].find((element) => element.textContent.trim().startsWith('See its'))
const filesLinkText = () => filesLink()?.textContent.trim()

let root = null
function AppearanceChoices() {
  const { setTheme } = usePreferences()
  return <div hidden>
    <button id="choose-light" onClick={() => setTheme('light')}>Light</button>
    <button id="choose-dark" onClick={() => setTheme('dark')}>Dark</button>
    <button id="choose-warm" onClick={() => setTheme('warm')}>Warm</button>
  </div>
}

async function openPage(name) {
  root?.unmount()
  scenario = SCENARIOS[name]
  const reads = summaryReads
  root = createRoot(document.getElementById('root'))
  root.render(
    <MemoryRouter initialEntries={[`/monitor/${projectId}`]}>
      <AuthProvider>
        <PreferencesProvider>
          <AppearanceChoices />
          <ExecutionMonitor projectId={projectId} />
        </PreferencesProvider>
      </AuthProvider>
    </MemoryRouter>,
  )
  await waitFor(() => summaryReads > reads && tab('Answer') && band(), `The ${name} project did not load`)
  await frames(5)
}

async function openTab(label) {
  tab(label).click()
  await waitFor(() => tab(label)?.getAttribute('aria-selected') === 'true', `${label} did not open`)
  await frames(3)
}

function deployedAppShown() {
  return {
    tab: Boolean(tab('Preview')),
    band: Boolean(band().querySelector(`a[href="${appUrl}"]`)),
    header: Boolean(header().querySelector(`a[href="${appUrl}"]`)),
  }
}

async function verifyRequestInBand() {
  assert(header().querySelector('h1')?.textContent === 'AppFactory school places', 'The header does not show the masked project title')
  assert(!header().textContent.includes('Line 1 of'), 'The header still repeats the request')
  assert(band().textContent.includes('Your request'), 'The band does not show the request')
  const text = [...band().querySelectorAll('p')].find((element) => element.textContent.startsWith('Line 1 of'))
  assert(text, 'The band does not show the request text')
  assert(text.scrollHeight > text.clientHeight + 1, 'A long request is not cut short')
  await waitFor(() => buttonIn(band(), 'Show more'), 'A cut request offers no Show more')
  buttonIn(band(), 'Show more').click()
  await waitFor(() => buttonIn(band(), 'Show less'), 'Show more did not turn into Show less')
  assert(buttonIn(band(), 'Show less').getAttribute('aria-expanded') === 'true', 'Show less does not say the request is expanded')
  assert(text.scrollHeight <= text.clientHeight + 1, 'Show more did not show the whole request')
  buttonIn(band(), 'Show less').focus()
  buttonIn(band(), 'Show less').click()
  await waitFor(() => buttonIn(band(), 'Show more'), 'Show less did not cut the request again')
  assert(document.activeElement === buttonIn(band(), 'Show more'), 'Show less lost keyboard focus')
}

async function verifyFilesFitOnAPhone() {
  await openTab('Files')
  // 328px is what a 360px phone, the narrowest DESIGN.md reflows to, leaves inside the page's 16px gutters.
  panel().style.width = '328px'
  for (const section of ['Uploaded by User', 'Large Tool Outputs']) {
    const toggle = [...panel().querySelectorAll('button[aria-expanded]')].find((element) => element.textContent.includes(section))
    assert(toggle, `The Files tab has no ${section} section`)
    if (toggle.getAttribute('aria-expanded') !== 'true') toggle.click()
  }
  const rows = () => [...panel().querySelectorAll('.p-4.rounded-lg')]
  await waitFor(() => rows().length === 5, 'The Files tab did not list three sandbox files, the upload and the tool output')
  await frames(5)
  const overflowing = rows().filter((row) => {
    const right = row.getBoundingClientRect().right
    return row.scrollWidth > row.clientWidth + 1 || [...row.querySelectorAll('*')].some((element) => element.getBoundingClientRect().right > right + 1)
  })
  assert(overflowing.length === 0, 'File rows overflow a phone-width Files tab: ' + overflowing.map((row) => row.textContent.slice(0, 40)).join(' | '))
  const path = [...panel().querySelectorAll('p')].find((element) => element.textContent === longPath)
  assert(path && path.scrollWidth <= path.clientWidth + 1, 'A long sandbox path is cut instead of wrapping')
  const names = rows().map((row) => row.querySelector('p')).filter((element) => sandboxPaths.includes(element?.textContent))
  assert(names.length === 3, `Expected 3 sandbox file names, found ${names.length}`)
  // A path wraps rather than being cut, so one short of room takes more than a line.
  const wrapped = (element) => element.getBoundingClientRect().height > parseFloat(getComputedStyle(element).lineHeight) * 1.5
  const squeezed = names.filter((element) => wrapped(element) && element.clientWidth < 200)
  assert(squeezed.length === 0, 'File names are squeezed beside their buttons: ' + squeezed.map((element) => `${element.textContent.slice(0, 24)} ${element.clientWidth}px`).join(', '))
  panel().style.width = ''
}

async function verifyDeployedProject() {
  await openPage('deployed')
  await verifyRequestInBand()
  await waitFor(() => band().textContent.includes('1,240 school places'), 'The band did not show the answer')
  assert(!band().textContent.includes('school_places_by_block') && !band().textContent.includes('summary.md'), 'The band still lists files')
  const shown = deployedAppShown()
  assert(shown.tab && shown.band && shown.header, 'A deployed app is missing from the page: ' + JSON.stringify(shown))
  assert(band().querySelector(`a[href="${appUrl}"]`).target === '_blank', 'The band opens the app in this tab')
  const labels = mainTabs().map((element) => element.textContent.trim().replace(/[\d/]+$/, ''))
  assert(JSON.stringify(labels) === JSON.stringify(['Answer', 'Preview', 'Files', 'Plan', 'Conversation', 'Details']), 'Unexpected tabs: ' + labels.join(', '))
  await openTab('Preview')
  const frame = panel().querySelector('iframe[title="Deployed app preview"]')
  assert(frame?.getAttribute('src') === appUrl, 'The Preview tab does not show the app')
  const wideLayout = matchMedia('(min-width: 1024px)').matches
  const box = frame.getBoundingClientRect()
  const availableWidth = frame.parentElement.clientWidth
  assert(Math.abs(box.width - availableWidth) <= 1 && box.height > 400,
    `The preview does not fill its ${availableWidth}px panel: ${Math.round(box.width)}x${Math.round(box.height)}`)
  if (wideLayout) assert(box.width > 600, `The desktop preview is too narrow: ${Math.round(box.width)}px`)
  assert(box.left >= 0 && box.right <= innerWidth + 1, 'The preview overflows the viewport')
  await verifyPreviewPalettes(frame, surfaces('paper'), { waitFor, assert })
  if (wideLayout) {
    await openTab('Conversation')
    const chatFrame = panel().querySelector('iframe[title="Deployed app preview"]')
    assert(chatFrame?.getAttribute('src') === appUrl, 'The conversation does not show the deployed app')
    await verifyPreviewPalettes(chatFrame, surfaces('mist-soft'), { waitFor, assert })
  }
  await openTab('Plan')
  assert(panel().textContent.includes('Count school places per block'), 'The Plan tab does not list the tasks')
  await openTab('Details')
  const detailLabels = [...panel().querySelectorAll('[role="tab"]')].map((element) => element.textContent.trim())
  assert(detailLabels.some((label) => label.startsWith('Overview')), 'Details lost its own tabs')
  assert(!detailLabels.some((label) => label.startsWith('Tasks')), 'Details still has Tasks: ' + detailLabels.join(', '))
  await verifyFilesFitOnAPhone()
}

async function verifyRunningProject() {
  await openPage('running')
  await waitFor(() => buttonIn(band(), '0 of 3 tasks done'), 'The band does not link its task progress')
  assert(band().textContent.includes('Execution phase'), 'The band lost the phase')
  buttonIn(band(), '0 of 3 tasks done').click()
  await waitFor(() => tab('Plan')?.getAttribute('aria-selected') === 'true', 'Task progress did not open the plan')
  assert(panel().textContent.includes('Rank candidate sites'), 'The plan it opened lists no tasks')
  const shown = deployedAppShown()
  assert(!shown.tab && !shown.band && !shown.header, 'A project with no deploy offers an app: ' + JSON.stringify(shown))
}

async function verifyFinishedWithoutAnswer() {
  await openPage('noAnswer')
  await waitFor(() => band().textContent.includes('The run finished without a written answer.'), 'The band did not say there is no written answer')
  assert(!band().textContent.includes('listed here'), 'The band still says its files are listed in it')
  assert(filesLinkText() === 'See its files', `Before Files reads the sandbox the band should link to the files without a number: ${filesLinkText()}`)
  filesLink().click()
  await waitFor(() => tab('Files')?.getAttribute('aria-selected') === 'true', 'See its files did not open the Files tab')
  await waitFor(() => filesLinkText() === 'See its 1 file', `Once Files read the sandbox the band should count the attachment alone: ${filesLinkText()}`)

  await openPage('noFiles')
  await waitFor(() => band().textContent.includes('The run finished without a written answer.'), 'The band of a run with no files did not say there is no written answer')
  assert(filesLinkText() === 'See its files', `Before Files reads the sandbox a run with no files should still link to them: ${filesLinkText()}`)
  filesLink().click()
  await waitFor(() => panel()?.textContent.includes('No files yet'), 'Files of a run with no files does not say there are none')
  await waitFor(() => !filesLink(), `Once Files found no files the band still links to them: ${filesLinkText()}`)
}

async function verifyFailedDeployShowsNoApp() {
  await openPage('failedDeploy')
  const shown = deployedAppShown()
  assert(!shown.tab && !shown.band && !shown.header, 'A failed deploy still offers its app: ' + JSON.stringify(shown))
  await openTab('Conversation')
  assert(!document.querySelector('iframe'), 'A failed deploy still shows a live preview beside the chat')
}

async function verify() {
  sessionStorage.clear()
  await verifyDeployedProject()
  await verifyRunningProject()
  await verifyFinishedWithoutAnswer()
  await verifyFailedDeployShowsNoApp()
  result.textContent = 'PASS: the band shows the request (cut, with Show more), the answer and the deployed app, but no files; tabs are Answer, Preview, Files, Plan, Conversation and Details; task progress opens the plan, a run without an answer links to its files and gives their number once Files has read the sandbox, a failed deploy shows no app anywhere, and file rows fit a phone'
  result.style.color = '#86efac'
}

async function show(name, tabLabel) {
  assert(SCENARIOS[name], `No scenario called ${name}`)
  await openPage(name)
  if (tabLabel) await openTab(tabLabel)
  result.style.display = 'none'
  document.body.style.background = 'transparent'
}

const run = params.has('show') ? show(params.get('show'), params.get('tab')) : verify()
run.catch((error) => {
  result.style.display = 'block'
  result.textContent = 'FAIL: ' + error.message
  result.style.color = '#fca5a5'
})
