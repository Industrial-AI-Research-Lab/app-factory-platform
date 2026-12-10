export const projectId = 'project-1'
const at = '2026-11-23T10:00:00Z'
const encoder = new TextEncoder()
const base = `/api/projects/${projectId}`

export const REPORT = 'Отчёт по зонам.md'
export const NO_EXTENSION = 'out/данные без расширения'
export const GONE = 'gone.csv'
export const STOPPED = 'stopped.csv'
export const TWIN = 'out/zones.geojson'
export const TOOL_OUTPUT = '.AppFactory/tool_results/search-1.json'
export const LONG_PATH = 'outputs/blocksnet/accessibility/школьные_места_по_кварталам_и_времени_пешком_2026-10-01_итоговая_версия.geojson'
export const BYTES = {
  [REPORT]: encoder.encode('# Итог\r\nМест: 1 240\n'),
  [NO_EXTENSION]: Uint8Array.from({ length: 256 }, (_, index) => index),
}

const file = (path, size = 2048, extra = {}) => ({ path, type: 'file', size, modified_at: at, readable: true, ...extra })
const dir = (path, extra = {}) => file(path, 4096, { type: 'directory', ...extra })
const running = (entries, extra = {}) => ({ state: 'running', entries, truncated: false, limit: 5000, ...extra })
const SAVED_AT = '2026-11-24T21:40:00Z'
const closedSandbox = () => ({ state: 'closed', saved_at: SAVED_AT, entries: [], truncated: false, limit: 5000 })

export const NOT_IN_SANDBOX = ['notes/plan.md', 'a2a/run-1/blocksnet-response/result.csv', '/tmp/final_response_raw.json']
const RECORDS = [
  { path: `./${TWIN}`, type: 'geojson', content: '{"type":"FeatureCollection","features":[]}', size_bytes: 42, updated_at: at },
  { path: NOT_IN_SANDBOX[0], type: 'markdown', content: '# Plan', size_bytes: 6, updated_at: at },
  { path: NOT_IN_SANDBOX[1], type: 'csv', content: 'zone,value\n1,2\n', size_bytes: 15, updated_at: at },
  { path: NOT_IN_SANDBOX[2], type: 'json', content: '{"status":"ok"}', size_bytes: 15, updated_at: at },
]
const UPLOAD = {
  id: 'att-1',
  filename: 'tz.pdf',
  path: 'user_attachments/tz.pdf',
  size_bytes: 4096,
  content_type: 'application/pdf',
  source: 'user',
  download_url: `/projects/${projectId}/attachments/att-1`,
}
const SPILL = { ref_id: 'arch-1', tool_id: 'search', agent_id: 'analyst', size_bytes: 900000, content_type: 'application/json', created_at: at }
export const SAVED_COPY = { ref_id: 'arch-2', path: TWIN, size_bytes: 42, content_type: 'application/geo+json', created_at: at }
const REFS = [SPILL, SAVED_COPY]
export const STORAGE_URLS = { upload: 'https://storage.test/tz.pdf', spill: 'https://storage.test/arch-1.json' }
export const ARCHIVE_URL = `${base}/workspace/archive?token=link-1`
const WITH_RECORDS = { artifacts: RECORDS, user_attachments: [UPLOAD] }
const NOTHING_ELSE = { artifacts: [], user_attachments: [] }

const FILES = [
  dir('.AppFactory'),
  dir('out'),
  file('README', 120),
  file(REPORT, BYTES[REPORT].length),
  file(GONE, 10),
  file(STOPPED, 10),
  file('report$HOME.txt', 64, { readable: false }),
  dir('data$x', { readable: false }),
  file('latest', 9, { type: 'symlink' }),
  dir('.AppFactory/tool_results'),
  file('out/AppFactory summary.csv', 900),
  file(TWIN, 42),
  file(NO_EXTENSION, 256),
  file(LONG_PATH, 1003520),
  file(TOOL_OUTPUT, 900000),
]

export const SCENARIOS = {
  running: { project: WITH_RECORDS, refs: REFS, sandbox: running(FILES) },
  empty: { project: NOTHING_ELSE, sandbox: running([dir('out')]) },
  closed: { project: WITH_RECORDS, sandbox: { state: 'closed', entries: [], truncated: false, limit: 5000 } },
  none: { project: NOTHING_ELSE, sandbox: { state: 'none', entries: [], truncated: false, limit: 5000 } },
  'uploads-only': { project: { artifacts: [], user_attachments: [UPLOAD] }, sandbox: { state: 'none', entries: [], truncated: false, limit: 5000 } },
  failed: { project: WITH_RECORDS, refs: REFS, sandbox: running([file(TWIN, 42), file('README', 120)]), failures: 1 },
  'failed-alone': { project: NOTHING_ELSE, sandbox: running([file('README', 120)]), failures: 1 },
  unreadable: {
    project: NOTHING_ELSE,
    sandbox: running([
      file('result.csv', 300),
      file('report$HOME.txt', 64, { readable: false }),
      file('карта�.geojson', 64, { readable: false }),
      dir('data$x', { readable: false }),
      file('latest', 9, { type: 'symlink' }),
    ]),
  },
  truncated: { project: WITH_RECORDS, sandbox: running([file('a.csv', 10), file('b.csv', 10)], { truncated: true }) },
  loading: { project: WITH_RECORDS, sandbox: running([]), hold: true },
  'run-ends': { project: WITH_RECORDS, refs: REFS, sandbox: running(FILES), noAnswer: true },
  gate: { project: WITH_RECORDS, refs: REFS, sandbox: running(FILES), noAnswer: true, gate: true },
  stopped: {
    project: WITH_RECORDS,
    refs: REFS,
    sandbox: closedSandbox(),
    savedFiles: [dir('out'), file('README', 120), file(REPORT, BYTES[REPORT].length), file(TWIN, 42), file(NO_EXTENSION, 256)],
  },
}
const GATE = { id: 'gate-1', type: 'approval', status: 'pending', content: 'Approve the zone plan?', sequence: 2, timestamp: at }

export const reads = { summary: 0, listing: 0, saved: 0, archiveLinks: 0 }
export const contentRequests = []
export const notices = []
window.addEventListener('app-notify', (event) => notices.push(event.detail))

export const opened = []
window.open = (url) => {
  opened.push(String(url))
  return null
}

export const saved = []
const createObjectURL = URL.createObjectURL.bind(URL)
URL.createObjectURL = (blob) => {
  const url = createObjectURL(blob)
  saved.push({ url, blob, name: null })
  return url
}
const anchorClick = HTMLAnchorElement.prototype.click
HTMLAnchorElement.prototype.click = function click() {
  if (!this.hasAttribute('download')) return anchorClick.call(this)
  const download = saved.find((item) => item.url === this.href)
  if (download) download.name = this.download
}

let scenario = SCENARIOS.running
let sandbox = null
let savedEntries = null
let failuresLeft = 0
let status = 'running'
let gateOpen = false
let archiveRefusals = 0
const eventStreams = new Set()
const messageStreams = new Set()
let eventCount = 0

export function selectScenario(name) {
  scenario = SCENARIOS[name]
  if (!scenario) throw new Error(`No scenario called ${name}`)
  sandbox = structuredClone(scenario.sandbox)
  savedEntries = structuredClone(scenario.savedFiles ?? null)
  failuresLeft = scenario.failures ?? 0
  status = scenario.sandbox.state === 'closed' ? 'completed' : 'running'
  gateOpen = Boolean(scenario.gate)
  reads.listing = 0
  reads.saved = 0
  reads.archiveLinks = 0
  archiveRefusals = 0
}

function send(streams, frame) {
  for (const stream of streams) {
    try {
      stream.enqueue(encoder.encode(frame))
    } catch {
      streams.delete(stream)
    }
  }
}

function emit(type, data) {
  eventCount += 1
  send(eventStreams, `event: ${type}\ndata: ${JSON.stringify(data)}\nid: event-${String(eventCount).padStart(6, '0')}\n\n`)
}

// The sandbox is left running, as the server leaves it when the project completes.
export function endRun() {
  status = 'completed'
  emit('project_completed', { project_id: projectId })
}

// The server saves the sandbox and removes it once the last work on it ends, then says so;
// a backend that stops saves it on the way down, perhaps with no event the page sees.
export function closeSandbox({ tell = true } = {}) {
  if (sandbox.state === 'running') savedEntries = structuredClone(sandbox.entries)
  sandbox = closedSandbox()
  if (tell) emit('sandbox_closed', { project_id: projectId, sandbox_id: 'sb-1', snapshot_id: 'snap-1' })
}

// The next ZIP link is refused, as for a project the user can no longer open.
export function refuseArchiveLink() {
  archiveRefusals += 1
}

// A chat reply after the run opens the sandbox again from its snapshot.
export function openSandbox() {
  sandbox = running(structuredClone(savedEntries ?? []))
  emit('sandbox_opened', { project_id: projectId, sandbox_id: 'sb-2' })
}

// The page loses its event stream, as when the backend restarts, and reconnects a few seconds later.
export function dropEventStream() {
  for (const stream of eventStreams) {
    try {
      stream.close()
    } catch {
      // A stream the page already left errored with its abort.
    }
  }
  eventStreams.clear()
}

// Stop and revert ends the run with no final status, and the sandbox is saved and removed
// once the revert lets go of it.
function stopAndRevert() {
  status = 'initialized'
  emit('project_reverting', { project_id: projectId })
  emit('project_reverted', { project_id: projectId, prefill_input: '' })
  closeSandbox()
  return json({ status: 'ok' })
}

// The server reopens the approval a revert went back to only after sending project_reverted.
export function reopenGate() {
  gateOpen = true
  send(messageStreams, `event: message\ndata: ${JSON.stringify(GATE)}\n\n`)
}

export function writeSandboxFile(path, bytes) {
  sandbox.entries.push(file(path, bytes.length))
  BYTES[path] = bytes
}

const heldOpenStream = (options, frames, streams) => new Response(new ReadableStream({
  start(controller) {
    streams?.add(controller)
    options.signal?.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')), { once: true })
    frames.forEach((frame) => controller.enqueue(encoder.encode(frame)))
  },
}), { headers: { 'Content-Type': 'text/event-stream' } })

const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })

function content(path, fromSaved) {
  contentRequests.push(fromSaved ? `saved:${path}` : path)
  if (path === GONE) return json({ detail: "no such file in the project's sandbox" }, 404)
  if (fromSaved) {
    if (!savedEntries?.some((entry) => entry.path === path)) return json({ detail: "no such file in the project's saved files" }, 404)
  } else if (path === STOPPED || sandbox.state !== 'running') {
    return json({ detail: { code: 'sandbox_not_running', message: "the project's sandbox is not running" } }, 409)
  }
  const bytes = BYTES[path] ?? encoder.encode(`content of ${path}`)
  return new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(bytes.length) } })
}

window.fetch = async (input, options = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, window.location.origin)
  const method = options.method || 'GET'
  if (method === 'POST' && url.pathname === `${base}/revert/preview`) return json({})
  if (method === 'POST' && url.pathname === `${base}/stop-and-revert-latest`) return stopAndRevert()
  if (method !== 'GET') throw new Error('Unexpected request: ' + method + ' ' + url.pathname)
  if (url.pathname === `${base}/events`) return heldOpenStream(options, ['event: replay_complete\ndata: {}\n\n'], eventStreams)
  if (url.pathname === `${base}/messages/stream`) return heldOpenStream(options, [], messageStreams)
  if (url.pathname === `${base}/workspace/files/content`) {
    return content(url.searchParams.get('path'), url.searchParams.get('saved') === '1')
  }
  if (url.pathname === `${base}/workspace/archive/download-url`) {
    reads.archiveLinks += 1
    if (archiveRefusals > 0) {
      archiveRefusals -= 1
      return json({ detail: 'Project not found' }, 404)
    }
    return json({ url: ARCHIVE_URL.slice('/api'.length), expires_in_seconds: 60 })
  }
  if (url.pathname === `${base}/workspace/files` && url.searchParams.get('saved') === '1') {
    reads.saved += 1
    if (!savedEntries) return json({ state: 'none', entries: [], truncated: false, limit: 5000 })
    return json({ state: 'saved', saved_at: SAVED_AT, entries: structuredClone(savedEntries), truncated: false, limit: 5000 })
  }
  if (url.pathname === `${base}/workspace/files`) {
    reads.listing += 1
    if (scenario.hold) return new Promise(() => {})
    if (failuresLeft > 0) {
      failuresLeft -= 1
      return json({ detail: "the project's sandbox did not answer; try again" }, 502)
    }
    return json(structuredClone(sandbox))
  }
  if (url.pathname === base) {
    reads.summary += 1
    return json({
      project_id: projectId,
      title: 'Zones',
      status,
      created_at: at,
      ...(status === 'completed' ? { finished_at: at } : {}),
      current_run_id: 'run-a',
      pending_approvals: [],
      metadata: {},
      ...scenario.project,
    })
  }
  if (url.pathname === `${base}/runs`) return json({ runs: [] })
  if (url.pathname === `${base}/archive`) return json({ refs: scenario.refs ?? [] })
  if (url.pathname === `${base}/attachments/att-1`) return json({ url: STORAGE_URLS.upload })
  if (url.pathname === `${base}/archive/arch-1/download-url`) return json({ url: STORAGE_URLS.spill })
  if (url.pathname === `${base}/messages`) {
    const messages = [
      { id: 'm1', type: 'user', content: 'Map the zones', sequence: 1, timestamp: at },
      ...(scenario.noAnswer ? [] : [{ id: 'm2', type: 'assistant', content: 'The zones are mapped.', sequence: 2, timestamp: at }]),
      ...(gateOpen ? [GATE] : []),
    ]
    return json({ messages, latest_sequence: messages.length })
  }
  return json({})
}
