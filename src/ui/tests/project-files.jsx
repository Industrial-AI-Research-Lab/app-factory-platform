import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import NotificationCenter from '../src/components/NotificationCenter'
import ExecutionMonitor from '../src/pages/ExecutionMonitor'
import { AuthProvider } from '../src/hooks/useAuth'
import { PreferencesProvider } from '../src/preferences/PreferencesProvider'
import {
  ARCHIVE_URL, BYTES, GONE, LONG_PATH, NOT_IN_SANDBOX, NO_EXTENSION, REPORT, SAVED_COPY, STOPPED, STORAGE_URLS, TWIN,
  closeSandbox, contentRequests, dropEventStream, endRun, notices, openSandbox, opened, projectId, reads, refuseArchiveLink,
  reopenGate, saved, selectScenario, writeSandboxFile,
} from './project-files.backend.js'
import '../src/index.css'

const result = document.getElementById('result')
const params = new URLSearchParams(window.location.search)
const encoder = new TextEncoder()
Object.defineProperty(navigator, 'languages', { configurable: true, value: ['en-US'] })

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

const mainTabs = () => [...(document.querySelector('[role="tablist"]')?.querySelectorAll('[role="tab"]') || [])]
const tab = (label) => mainTabs().find((element) => element.textContent.trim().startsWith(label))
const filesBadge = () => tab('Files')?.querySelector('.tabular-nums')?.textContent ?? ''
const panel = () => document.querySelector('[role="tabpanel"]')
const heading = (start) => [...(panel()?.querySelectorAll('h3, h4') || [])].find((element) => element.textContent.trim().startsWith(start))
const headingText = (start) => heading(start)?.textContent.trim()
const sandboxSection = () => heading('Sandbox Files')?.parentElement.parentElement
const rows = (scope) => [...(scope?.querySelectorAll('.p-4.rounded-lg') || [])]
const rowNamed = (scope, name) => rows(scope).find((row) => row.querySelector('p')?.textContent === name)
const buttonIn = (scope, label) => [...(scope?.querySelectorAll('button') || [])].find((element) => element.textContent.trim() === label)
const toolsToggle = () => [...(sandboxSection()?.querySelectorAll('button[aria-expanded]') || [])].find((element) => element.textContent.includes('Tool Outputs'))
const seeFiles = () => [...document.querySelectorAll('button')].find((element) => element.textContent.trim().startsWith('See its'))
const zipButton = () => buttonIn(panel(), 'Download All as ZIP')
const noticeText = () => document.getElementById('notices')?.textContent || ''
const sameBytes = (left, right) => left.length === right.length && left.every((byte, index) => byte === right[index])

function typeFilter(value) {
  const input = panel().querySelector('input[type="search"]')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

let root = null
async function openPage(name) {
  root?.unmount()
  selectScenario(name)
  const before = reads.summary
  root = createRoot(document.getElementById('root'))
  root.render(
    <MemoryRouter initialEntries={[`/monitor/${projectId}`]}>
      <AuthProvider>
        <PreferencesProvider>
          <ExecutionMonitor projectId={projectId} />
          <div id="notices"><NotificationCenter /></div>
        </PreferencesProvider>
      </AuthProvider>
    </MemoryRouter>,
  )
  await waitFor(() => reads.summary > before && tab('Files'), `The ${name} project did not load`)
  await frames(5)
}

async function openTab(label) {
  tab(label).click()
  await waitFor(() => tab(label)?.getAttribute('aria-selected') === 'true', `${label} did not open`)
  await frames(3)
}

async function download(name) {
  const row = rowNamed(sandboxSection(), name)
  assert(row, `${name} has no sandbox row`)
  const [savedBefore, noticesBefore] = [saved.length, notices.length]
  buttonIn(row, 'Download').click()
  await waitFor(() => saved.length > savedBefore || notices.length > noticesBefore, `Downloading ${name} did nothing`)
  await waitFor(() => buttonIn(rowNamed(sandboxSection(), name), 'Download'), `${name} stayed busy after its download`)
  return { files: saved.slice(savedBefore), notices: notices.slice(noticesBefore) }
}

async function verifyDownloads() {
  for (const [path, name] of [[REPORT, REPORT], [NO_EXTENSION, 'данные без расширения']]) {
    const { files } = await download(path)
    assert(files.length === 1 && files[0].name === name, `${path} was not saved as ${name}: ${JSON.stringify(files.map((item) => item.name))}`)
    assert(sameBytes(new Uint8Array(await files[0].blob.arrayBuffer()), BYTES[path]), `${path} did not download byte for byte`)
    assert(contentRequests.at(-1) === path, `The download asked for ${contentRequests.at(-1)}, not ${path}`)
  }
  assert(location.pathname.endsWith('/tests/project-files.html'), 'A download navigated away from the page')
  for (const [path, key, text] of [
    [GONE, 'projectsUi.workspaceFiles.downloadMissing', 'This file is no longer in the sandbox. Refresh the list.'],
    [STOPPED, 'projectsUi.workspaceFiles.downloadStopped', 'The sandbox is no longer running. Refresh the list.'],
  ]) {
    const { files, notices: shown } = await download(path)
    assert(files.length === 0, `A refused download of ${path} still saved a file`)
    assert(shown[0]?.titleKey === 'projectsUi.shared.downloadFailed' && shown[0]?.messageKey === key, `${path} raised ${JSON.stringify(shown[0])}`)
    await waitFor(() => noticeText().includes(text), `The toast for ${path} does not say: ${text}`)
  }
}

function verifyUnservable(section) {
  for (const [name, reason] of [
    ['report$HOME.txt', 'The sandbox cannot open a file by this name, so it cannot be downloaded. Ask the agent to rename it.'],
    ['data$x', 'The sandbox cannot open a folder by this name, so its files are not listed. Ask the agent to rename it.'],
    ['latest', 'This is a link, not a file, so it cannot be downloaded.'],
  ]) {
    const row = rowNamed(section, name)
    assert(row?.textContent.includes(reason), `${name} does not say why it cannot be downloaded`)
    assert(!buttonIn(row, 'Download'), `${name} offers a download the sandbox would refuse`)
  }
}

function verifyFitsTheWidth() {
  const overflowing = rows(panel()).filter((row) => {
    const right = row.getBoundingClientRect().right
    return row.scrollWidth > row.clientWidth + 1 || [...row.querySelectorAll('*')].some((element) => element.getBoundingClientRect().right > right + 1)
  })
  assert(overflowing.length === 0, 'File rows overflow the tab: ' + overflowing.map((row) => row.textContent.slice(0, 40)).join(' | '))
  assert(document.documentElement.scrollWidth <= innerWidth + 1, 'The page scrolls sideways')
  const name = rowNamed(sandboxSection(), LONG_PATH)?.querySelector('p')
  assert(name && name.scrollWidth <= name.clientWidth + 1, 'A long path is cut instead of wrapping')
}

function verifyNoRecords(when) {
  assert(!heading('Generated Artifacts'), `${when} the tab lists the records: ${headingText('Generated Artifacts')}`)
  for (const path of NOT_IN_SANDBOX) {
    assert(!rowNamed(panel(), path), `${path}, a record the sandbox does not hold, is listed ${when.toLowerCase()}`)
  }
}

async function verifyZip() {
  const [openedBefore, savedBefore, linksBefore] = [opened.length, saved.length, reads.archiveLinks]
  zipButton().click()
  await waitFor(() => opened.length > openedBefore, 'Download All as ZIP opened no link')
  assert(opened.at(-1) === ARCHIVE_URL, `Download All as ZIP opened ${opened.at(-1)}, not ${ARCHIVE_URL}`)
  await waitFor(() => zipButton() && !zipButton().disabled, 'Download All as ZIP stayed busy after its link opened')
  refuseArchiveLink()
  const noticesBefore = notices.length
  zipButton().click()
  await waitFor(() => notices.length > noticesBefore, 'A refused ZIP link raised nothing')
  assert(notices.at(-1).titleKey === 'projectsUi.artifact.zipFailed', `A refused ZIP link raised ${JSON.stringify(notices.at(-1))}`)
  await waitFor(() => noticeText().includes('ZIP failed'), 'The toast for a refused ZIP link does not say the ZIP failed')
  await waitFor(() => zipButton() && !zipButton().disabled, 'Download All as ZIP stayed busy after its link was refused')
  assert(opened.length === openedBefore + 1, `A refused ZIP link opened ${opened.at(-1)}`)
  assert(saved.length === savedBefore, 'The ZIP was saved from the page rather than by the browser')
  assert(reads.archiveLinks === linksBefore + 2, `Two clicks asked for ${reads.archiveLinks - linksBefore} ZIP links`)
}

function verifyToolOutputsOnly() {
  assert(headingText('Large Tool Outputs') === 'Large Tool Outputs (1)', `Large Tool Outputs shows ${headingText('Large Tool Outputs')}`)
  assert(rowNamed(panel(), 'search'), 'The tool output is not listed')
  assert(!rowNamed(panel(), SAVED_COPY.ref_id), 'The stored copy of a saved file is listed as a tool output')
}

async function verifyRunningSandbox() {
  await openPage('running')
  assert(reads.listing === 0, 'The sandbox was listed before the Files tab opened')
  await waitFor(() => filesBadge() === '2', `Before the list, the badge should count the upload and the tool output: ${filesBadge()}`)
  await openTab('Files')
  await waitFor(() => headingText('Sandbox Files') === 'Sandbox Files (12)', `The sandbox section shows ${headingText('Sandbox Files')}`)
  assert(reads.listing === 1, `Opening Files read the sandbox ${reads.listing} times`)
  const section = sandboxSection()
  for (const name of ['README', REPORT, NO_EXTENSION, TWIN, LONG_PATH, 'out/AppFactory summary.csv']) {
    assert(rowNamed(section, name), `${name} is not listed`)
  }
  assert(!rowNamed(section, 'out') && !rowNamed(section, '.AppFactory'), 'A folder the sandbox walked is listed as a row')
  verifyNoRecords('While the sandbox runs')
  const twins = rows(panel()).filter((row) => row.querySelector('p')?.textContent.replace(/^\.\//, '') === TWIN)
  assert(twins.length === 1, `${TWIN} is listed ${twins.length} times`)
  assert(headingText('Uploaded by User') === 'Uploaded by User (1)', 'The upload left its own section')
  assert(filesBadge() === '14', `The badge should count 12 sandbox rows, 1 upload and 1 tool output: ${filesBadge()}`)
  heading('Large Tool Outputs').closest('button').click()
  await waitFor(() => rowNamed(panel(), 'search'), 'Large Tool Outputs did not open')
  verifyToolOutputsOnly()
  assert(!panel().textContent.toLowerCase().includes('AppFactory'), 'A path shows the old product name')
  verifyUnservable(section)
  verifyFitsTheWidth()

  assert(toolsToggle()?.getAttribute('aria-expanded') === 'false', 'Tool outputs are open by default')
  assert(!rowNamed(section, '.AppFactory/tool_results/search-1.json'), 'A closed tool outputs group shows its files')
  typeFilter('search-1')
  await waitFor(() => rowNamed(sandboxSection(), '.AppFactory/tool_results/search-1.json'), 'The filter did not open the tool outputs it matched')
  assert(headingText('Sandbox Files') === 'Sandbox Files (1/12)', `The filtered count reads ${headingText('Sandbox Files')}`)
  typeFilter('no-such-file')
  await waitFor(() => sandboxSection()?.textContent.includes('No sandbox files match this filter.'), 'A filter with no match does not say so')
  typeFilter('')
  await waitFor(() => headingText('Sandbox Files') === 'Sandbox Files (12)', 'Clearing the filter did not bring the files back')
  assert(toolsToggle().getAttribute('aria-expanded') === 'false', 'Clearing the filter left tool outputs open')
  toolsToggle().click()
  await waitFor(() => rowNamed(sandboxSection(), '.AppFactory/tool_results/search-1.json'), 'Opening tool outputs shows no files')

  await verifyDownloads()
  await verifyZip()

  const summaryReads = reads.summary
  writeSandboxFile('out/written-by-bash.csv', encoder.encode('a,b\n1,2\n'))
  buttonIn(sandboxSection(), 'Refresh').click()
  await waitFor(() => rowNamed(sandboxSection(), 'out/written-by-bash.csv'), 'Refresh did not show a file written in the sandbox')
  assert(reads.listing === 2 && reads.summary === summaryReads, `Refresh read the sandbox ${reads.listing} times and the project ${reads.summary - summaryReads} times`)
  assert(filesBadge() === '15', `The badge did not count the new file: ${filesBadge()}`)
  await openTab('Answer')
  await openTab('Files')
  await waitFor(() => reads.listing === 3, 'Opening Files again did not read the sandbox again')
}

async function finishRun() {
  const before = reads.summary
  endRun()
  await waitFor(() => reads.summary > before && seeFiles(), 'The end of the run did not reach the page')
  await frames(5)
}

function verifyStoppedTab(after, listingReads) {
  assert(headingText('The sandbox is stopped') && !sandboxSection(), `After ${after} the tab shows ${headingText('Sandbox Files')}`)
  verifyNoRecords(`After ${after}`)
  assert(zipButton(), `After ${after} the tab does not offer the ZIP of the saved files`)
  assert(filesBadge() === '2', `After ${after} the badge should count the upload and the tool output: ${filesBadge()}`)
  assert(!panel().textContent.includes('Checking the sandbox'), `After ${after} the tab is still checking the sandbox`)
  assert(reads.listing === listingReads, `After ${after} the tab read the sandbox again: ${reads.listing} reads`)
}

function verifyStoppedAfterRun(listingReads) {
  verifyStoppedTab('the run', listingReads)
  assert(seeFiles().textContent.trim() === 'See its files', `With its saved files not listed the summary should give no number: ${seeFiles().textContent.trim()}`)
}

async function verifyRunEnd() {
  await openPage('run-ends')
  await openTab('Files')
  await waitFor(() => headingText('Sandbox Files') === 'Sandbox Files (12)', `During the run the sandbox section shows ${headingText('Sandbox Files')}`)
  assert(filesBadge() === '14', `During the run the badge should count 12 sandbox rows, 1 upload and 1 tool output: ${filesBadge()}`)
  await finishRun()
  await frames(10)
  assert(headingText('Sandbox Files') === 'Sandbox Files (12)' && reads.listing === 1, `When the run ends while its sandbox still runs, the tab shows ${headingText('Sandbox Files') ?? headingText('The sandbox is stopped')} after ${reads.listing} reads`)
  assert(seeFiles().textContent.trim() === 'See its 14 files', `With its sandbox listed the summary should count 12 sandbox rows, 1 upload and 1 tool output: ${seeFiles().textContent.trim()}`)
  closeSandbox()
  await waitFor(() => headingText('The sandbox is stopped'), `After the sandbox closed the open tab still lists it: ${headingText('Sandbox Files')}, badge ${filesBadge()}`)
  verifyStoppedAfterRun(2)
  assert(panel().textContent.includes('Its files were saved on '), 'The stopped sandbox does not say when its files were saved')

  await openPage('run-ends')
  await openTab('Files')
  await waitFor(() => headingText('Sandbox Files') === 'Sandbox Files (12)', 'The sandbox was not listed during the run')
  await openTab('Conversation')
  await finishRun()
  closeSandbox()
  await waitFor(() => filesBadge() === '2', `After the sandbox closed the badge still counts it: ${filesBadge()}`)
  assert(reads.listing === 1, `The sandbox closing behind another tab read it again: ${reads.listing} reads`)
  seeFiles().click()
  await waitFor(() => tab('Files')?.getAttribute('aria-selected') === 'true', 'See its files did not open the Files tab')
  await waitFor(() => headingText('The sandbox is stopped'), 'Files opened after the sandbox closed does not say it is stopped')
  await frames(5)
  verifyStoppedAfterRun(2)

  await openPage('run-ends')
  await finishRun()
  closeSandbox()
  // Nothing on the page shows the event arriving here, and an event that reaches an open tab reads again.
  await frames(10)
  await openTab('Files')
  await waitFor(() => headingText('The sandbox is stopped'), 'Files first opened after the sandbox closed does not say it is stopped')
  await frames(5)
  verifyStoppedAfterRun(1)
}

const header = () => document.querySelector('header')
const showsApproval = () => document.body.textContent.includes('Approve the zone plan?')

async function stopAndRevert() {
  buttonIn(header(), 'Stop').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse' }))
  const item = () => [...document.querySelectorAll('[role="menuitem"]')].find((element) => element.textContent.trim() === 'Stop and revert')
  await waitFor(item, 'The Stop menu did not open')
  item().click()
  const confirm = () => buttonIn(document.querySelector('[role="dialog"]'), 'Stop and revert')
  await waitFor(confirm, 'Stop and revert did not ask for confirmation')
  confirm().click()
}

async function verifyRevert() {
  await openPage('run-ends')
  await openTab('Files')
  await waitFor(() => headingText('Sandbox Files') === 'Sandbox Files (12)', 'The sandbox was not listed during the run')
  await stopAndRevert()
  await waitFor(() => buttonIn(header(), 'Revert to last message'), 'Stop and revert did not leave the project waiting for a message')
  await waitFor(() => headingText('The sandbox is stopped'), `After Stop and revert the open tab still lists the sandbox: ${headingText('Sandbox Files')}, badge ${filesBadge()}`)
  await frames(10)
  verifyStoppedTab('Stop and revert', 2)
  await openTab('Answer')
  await openTab('Files')
  await waitFor(() => headingText('The sandbox is stopped'), 'Files opened between runs does not say the sandbox is stopped')
  await frames(10)
  verifyStoppedTab('opening Files between runs', 3)
  reopenGate()
  await waitFor(showsApproval, 'The approval the revert went back to did not reach the page')
  await frames(10)
  verifyStoppedTab('the approval opened again', 3)

  await openPage('gate')
  await openTab('Files')
  await waitFor(() => showsApproval() && headingText('Sandbox Files') === 'Sandbox Files (12)', 'The sandbox was not listed while the run waited for approval')
  await stopAndRevert()
  await waitFor(() => headingText('The sandbox is stopped'), `After a revert that kept the approval open, the tab still lists the sandbox: ${headingText('Sandbox Files')}, badge ${filesBadge()}`)
  await frames(10)
  assert(showsApproval() && buttonIn(header(), 'Stop'), 'The revert closed the approval it went back to')
  verifyStoppedTab('a revert that kept the approval open', 2)

  await openPage('run-ends')
  await openTab('Files')
  await waitFor(() => headingText('Sandbox Files') === 'Sandbox Files (12)', 'The sandbox was not listed during the run')
  await openTab('Conversation')
  await stopAndRevert()
  await waitFor(() => filesBadge() === '2', `After Stop and revert from another tab the Files badge still counts the sandbox: ${filesBadge()}`)
  await frames(10)
  assert(reads.listing === 1, `Stop and revert from another tab read the sandbox again: ${reads.listing} reads`)
}

const savedNote = () => panel()?.textContent.includes('when the sandbox stopped')

async function verifyStoppedProject() {
  await openPage('stopped')
  await openTab('Files')
  await waitFor(() => headingText('The sandbox is stopped'), `A stopped project's tab does not say its sandbox is stopped: ${headingText('Sandbox Files')}`)
  assert(panel().textContent.includes('Its files were saved on '), 'The stopped sandbox does not say when its files were saved')
  verifyStoppedTab('opening a stopped project', 1)
  assert(reads.saved === 0, 'Opening the tab opened the saved files without being asked')
  const openedBefore = opened.length
  zipButton().click()
  await waitFor(() => opened.length > openedBefore, 'Download All as ZIP of a stopped project opened no link')
  assert(opened.at(-1) === ARCHIVE_URL, `Download All as ZIP of a stopped project opened ${opened.at(-1)}`)
  await waitFor(() => zipButton() && !zipButton().disabled, 'Download All as ZIP stayed busy')
  assert(reads.saved === 0 && headingText('The sandbox is stopped'), 'The ZIP of a stopped project made the tab open its saved files')

  buttonIn(panel(), 'Show saved files').click()
  await waitFor(() => headingText('Sandbox Files') === 'Sandbox Files (4)', `Show saved files did not list them: ${headingText('Sandbox Files') ?? headingText('The sandbox is stopped')}`)
  assert(savedNote(), 'The saved files do not say when they were saved')
  verifyNoRecords('Beside the saved files')
  assert(zipButton(), 'Beside the saved files the tab does not offer the ZIP')
  assert(filesBadge() === '6', `With the saved files listed the badge reads ${filesBadge()}`)
  assert(reads.saved === 1 && reads.listing === 1, `Show saved files read ${reads.saved} saved and ${reads.listing} live lists`)
  const { files } = await download(REPORT)
  assert(files.length === 1 && sameBytes(new Uint8Array(await files[0].blob.arrayBuffer()), BYTES[REPORT]), `${REPORT} did not download byte for byte from the saved files`)
  assert(contentRequests.at(-1) === `saved:${REPORT}`, `The download asked for ${contentRequests.at(-1)}, not the saved ${REPORT}`)

  await openTab('Conversation')
  await openTab('Files')
  await frames(10)
  assert(savedNote() && reads.saved === 1 && reads.listing === 1, `Opening Files again ${reads.saved > 1 ? 'opened the saved files again' : 'dropped them'}`)
  buttonIn(sandboxSection(), 'Refresh').click()
  await waitFor(() => reads.saved === 2 && savedNote(), 'Refresh did not read the saved files again')

  openSandbox()
  await waitFor(() => reads.listing === 2 && headingText('Sandbox Files') === 'Sandbox Files (4)' && !savedNote(), 'A sandbox opened after the run, as a chat reply opens it, was not listed in place of the saved files')
  closeSandbox()
  await waitFor(() => reads.listing === 3 && headingText('The sandbox is stopped'), 'The sandbox closing again did not bring back its stopped state')
  assert(reads.saved === 2, `The sandbox opening or closing read the saved files: ${reads.saved} reads`)
}

async function verifyReconnect() {
  await openPage('run-ends')
  await openTab('Files')
  await waitFor(() => headingText('Sandbox Files') === 'Sandbox Files (12)', 'The sandbox was not listed during the run')
  closeSandbox({ tell: false })
  dropEventStream()
  await waitFor(() => headingText('The sandbox is stopped'), `After the event stream came back the tab still lists a sandbox that closed while it was gone: ${headingText('Sandbox Files')}`)
  assert(reads.listing === 2, `The reconnect read the sandbox ${reads.listing - 1} times`)
}

async function verifyEmptySandbox() {
  await openPage('empty')
  await openTab('Files')
  await waitFor(() => panel().textContent.includes('No files yet') && buttonIn(panel(), 'Refresh'), 'An empty sandbox does not offer a refresh')
  writeSandboxFile('result.csv', encoder.encode('x'))
  buttonIn(panel(), 'Refresh').click()
  await waitFor(() => rowNamed(sandboxSection(), 'result.csv'), 'Refresh did not show the first file of an empty sandbox')
}

async function verifyWithoutRunningSandbox() {
  for (const [name, check, zip, badge] of [
    ['closed', () => headingText('Uploaded by User') === 'Uploaded by User (1)', false, '1'],
    ['none', () => panel().textContent.includes('No files yet'), false, ''],
    ['uploads-only', () => headingText('Uploaded by User') === 'Uploaded by User (1)', true, '1'],
  ]) {
    await openPage(name)
    await openTab('Files')
    await waitFor(() => reads.listing === 1 && check(), `A ${name} sandbox does not show the tab as expected`)
    await frames(5)
    assert(!sandboxSection() && !buttonIn(panel(), 'Refresh'), `A ${name} sandbox shows a sandbox section`)
    assert(!panel().textContent.includes('Checking the sandbox'), `A ${name} sandbox is still being checked`)
    verifyNoRecords(`With a ${name} sandbox`)
    assert(Boolean(zipButton()) === zip, `A ${name} sandbox ${zip ? 'does not offer' : 'offers'} the ZIP`)
    assert(filesBadge() === badge, `With a ${name} sandbox the badge reads ${filesBadge()}`)
  }
}

async function verifyOtherDownloads() {
  for (const [section, name, url] of [['Uploaded by User', 'tz.pdf', STORAGE_URLS.upload], ['Large Tool Outputs', 'search', STORAGE_URLS.spill]]) {
    heading(section).closest('button').click()
    await waitFor(() => rowNamed(panel(), name), `${section} did not open while the sandbox list has failed`)
    const openedBefore = opened.length
    buttonIn(rowNamed(panel(), name), 'Download').click()
    await waitFor(() => opened.length > openedBefore, `${name} in ${section} does not download while the sandbox list has failed`)
    assert(opened.at(-1) === url, `${name} opened ${opened.at(-1)}, not ${url}`)
  }
  assert(location.pathname.endsWith('/tests/project-files.html'), 'A download navigated away from the page')
}

async function verifyFailedList() {
  await openPage('failed')
  await openTab('Files')
  await waitFor(() => panel().querySelector('[role="alert"]')?.textContent.includes('Sandbox files could not be loaded'), 'A failed list shows no error')
  assert(panel().textContent.includes('The sandbox did not answer. Try again.'), 'The error does not say the sandbox did not answer')
  verifyNoRecords('Beside the error')
  assert(!zipButton(), 'Beside the error the tab offers a ZIP of files it could not list')
  assert(filesBadge() === '2', `Beside the error, the badge should count the upload and the tool output: ${filesBadge()}`)
  await verifyOtherDownloads()
  verifyToolOutputsOnly()
  buttonIn(panel(), 'Try again').click()
  await waitFor(() => rowNamed(sandboxSection(), TWIN), 'Try again did not list the sandbox')
  assert(zipButton(), 'Once the sandbox was listed the tab does not offer the ZIP')
  assert(filesBadge() === '4', `The badge should count 2 sandbox rows, 1 upload and 1 tool output: ${filesBadge()}`)

  await openPage('failed-alone')
  await openTab('Files')
  await waitFor(() => panel().textContent.includes('Sandbox files could not be loaded') && buttonIn(panel(), 'Try again'), 'A failed list in an otherwise empty tab shows no error')
  assert(!panel().textContent.includes('No files yet'), 'A failed list in an otherwise empty tab says there are no files')
  buttonIn(panel(), 'Try again').click()
  await waitFor(() => rowNamed(sandboxSection(), 'README'), 'Try again did not list the sandbox in an otherwise empty tab')
}

async function verifyCutList() {
  await openPage('truncated')
  await openTab('Files')
  await waitFor(() => headingText('Sandbox Files') === 'Sandbox Files (2+)', `A cut list is counted as ${headingText('Sandbox Files')}`)
  assert(panel().textContent.includes('The list stops at 5,000 entries, so some sandbox files are not shown.'), 'A cut list does not say where it stopped')
  assert(filesBadge() === '3+', `A cut list leaves the badge at ${filesBadge()}`)
  verifyNoRecords('Beside a cut list')
  assert(zipButton(), 'A cut list does not offer the ZIP, which holds the files past the cut')
}

async function verifyFirstLoad() {
  await openPage('loading')
  await openTab('Files')
  await waitFor(() => panel().textContent.includes('Checking the sandbox for files…'), 'The first list shows no loading state')
  assert(headingText('Uploaded by User') === 'Uploaded by User (1)', 'The upload waits for the sandbox')
  verifyNoRecords('While the first list loads')
  assert(!zipButton(), 'The ZIP is offered before the tab knows where the files are')
}

async function verify() {
  await verifyRunningSandbox()
  await verifyRunEnd()
  await verifyRevert()
  await verifyStoppedProject()
  await verifyReconnect()
  await verifyEmptySandbox()
  await verifyWithoutRunningSandbox()
  await verifyFailedList()
  await verifyCutList()
  await verifyFirstLoad()
  result.textContent = 'PASS: the Files tab lists the running sandbox on opening and on Refresh and never the records, tool outputs closed, unservable entries with their reason, byte-for-byte downloads and their refusals; Download All as ZIP opens the link the server mints and saves nothing in the page, and a refused link raises a toast; the list stays while the sandbox runs after its run, and when the server says the sandbox closed, the tab shows the sandbox stopped with the ZIP and counts the rest, read again only on an open tab; Stop and revert does the same, whether Files is open or was visited earlier, also when the page stays waiting for approval; a stopped project offers its saved files without opening them, and its ZIP opens none in the page; it lists them when asked, beside the ZIP, downloads them byte for byte from the saved files, keeps them when the tab is opened again and reads them again on Refresh; a sandbox that opens again replaces them with its live list, and one that closes brings the stopped state back; after the event stream drops and comes back, the tab reads the sandbox again; Large Tool Outputs leaves out stored copies of saved files; a sandbox the server cannot read offers no ZIP, and with no sandbox the ZIP is offered for uploads alone; a failed list says so, offers no ZIP and leaves the other downloads working; a cut list says so and still offers the ZIP; the first list offers no ZIP while it loads'
  result.style.color = '#86efac'
}

async function show(name) {
  await openPage(name)
  await openTab('Files')
  await frames(10)
  if (params.get('tools') === 'open') toolsToggle()?.click()
  if (params.get('saved') === 'open') {
    buttonIn(panel(), 'Show saved files')?.click()
    await waitFor(savedNote, 'The saved files did not open for the picture')
  }
  if (params.has('download')) buttonIn(rowNamed(sandboxSection(), params.get('download')), 'Download')?.click()
  await frames(10)
  result.style.display = 'none'
  document.body.style.background = 'transparent'
}

const run = params.has('show') ? show(params.get('show')) : verify()
run.catch((error) => {
  result.style.display = 'block'
  result.textContent = 'FAIL: ' + error.message
  result.style.color = '#fca5a5'
})
