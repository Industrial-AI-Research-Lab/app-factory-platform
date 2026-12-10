import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import ProjectAssistantPanel from '../src/components/ProjectAssistantPanel'
import '../src/index.css'

const result = document.getElementById('result')
const root = createRoot(document.getElementById('root'))
const posted = []
const turns = []
let answerRequests = 0
let firstLoad
let first = true
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
window.fetch = async (input, options = {}) => {
  const url = new URL(input, location.origin)
  if (url.pathname.endsWith('/assistant-history/missing/answer') && options.method === 'POST' && url.searchParams.get('run_id') === 'r1') {
    answerRequests++
    turns.find(turn => turn.id === 'missing').answer = 'Recovered reply'
    return json({routed_to:'metaagent'})
  }
  if (url.pathname.endsWith('/assistant-history')) {
    if (first) {
      first = false
      return new Promise(resolve => { firstLoad = resolve })
    }
    const run = url.searchParams.get('run_id')
    return json({run_id: run, turns: run === 'r1' ? turns : [], has_earlier: false})
  }
  if (!url.pathname.endsWith('/messages') || options.method !== 'POST' || url.searchParams.get('recipient') !== 'metaagent') {
    throw new Error('Unexpected request')
  }
  posted.push(url.searchParams.get('request_id'))
  if (posted.length === 1) return json({}, 503)
  turns.push({id:'q',sequence:7,mine:true,created_at:'2026-11-17T20:00:00Z',question:JSON.parse(options.body).content,answer:'The run has finished.'})
  return json({routed_to:'metaagent'})
}
function button(text) {
  return [...document.querySelectorAll('button')].find(el => el.textContent.trim() === text)
}
function assert(value, message) { if (!value) throw new Error(message) }
async function wait(check, message) {
  const deadline = performance.now() + 4500
  while (!check()) {
    if (performance.now() > deadline) throw new Error(message)
    await new Promise(resolve => setTimeout(resolve, 16))
  }
}
function Fixture({ run }) {
  const { search } = useLocation()
  return <><output data-search={search}/><ProjectAssistantPanel projectId="demo" runId={run} projectTitle="Project fixture"/></>
}
const mount = (run, search = '') => root.render(<MemoryRouter key={run + search} initialEntries={['/monitor/demo' + search]}>
  <Fixture run={run} />
</MemoryRouter>)
async function test() {
  mount('r1')
  await wait(() => button('Assistant'), 'missing opener')
  button('Assistant').click()
  await wait(() => firstLoad && document.querySelector('[role=status]'), 'loading state')
  firstLoad(json({}, 503))
  await wait(() => button('Retry'), 'history failure')
  button('Retry').click()
  await wait(() => button('What is the project waiting for?'), 'empty state')
  button('What is the project waiting for?').click()
  assert(document.activeElement.tagName === 'TEXTAREA', 'example restores composer focus')
  await wait(() => !button('Send').disabled, 'example fills draft')
  button('Send').click()
  await wait(() => document.body.textContent.includes('Couldn’t send your question'), 'send failure')
  assert(document.querySelector('textarea').value.length > 0, 'draft preserved on failure')
  button('Send').click()
  await wait(() => document.body.textContent.includes('The run has finished.'), 'persisted answer')
  assert(posted.length === 2 && posted[0] === posted[1], 'retry ID stable')
  const dialog = document.querySelector('[role=dialog]')
  const box = dialog.getBoundingClientRect()
  assert(box.left >= -1 && box.right <= innerWidth + 1 && dialog.scrollWidth <= dialog.clientWidth + 1, 'panel viewport fit')
  turns.push({id:'peer',sequence:9,mine:false,created_at:'2026-11-17T20:05:00Z',question:'Colleague question',answer:'Colleague reply'})
  turns.push({id:'missing',sequence:10,mine:false,created_at:'2026-11-17T20:06:00Z',question:'Unanswered question',answer:null})
  window.dispatchEvent(new CustomEvent('project_assistant_message', { detail: { project_id: 'demo', run_id: 'r1' } }))
  await wait(() => document.body.textContent.includes('Colleague reply'), 'shared refresh')
  const composer = document.querySelector('textarea')
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(composer, 'My next question')
  composer.dispatchEvent(new Event('input', {bubbles:true}))
  await wait(() => !button('Send').disabled, 'draft ready')
  button('Get a reply').click()
  await wait(() => document.body.textContent.includes('Recovered reply'), 'recovered answer')
  assert(answerRequests === 1 && posted.length === 2 && turns.length === 3, 'original question reused')
  assert(composer.value === 'My next question', 'recovering another reply preserves the draft')
  document.querySelector('button[aria-label="Close"]').click()
  await wait(() => !document.querySelector('[role=dialog]'), 'close')
  const previousTrigger = button('Assistant')
  mount('r2')
  await wait(() => button('Assistant') && button('Assistant') !== previousTrigger, 'new run opener')
  button('Assistant').click()
  await wait(() => button('What is the project waiting for?'), 'new run empty')
  assert(!document.body.textContent.includes('Colleague reply'), 'no stale cross-run messages')
  mount('r2', '?tab=chat&assistant_run=r1')
  await wait(() => document.querySelector('[role=dialog]') && document.body.textContent.includes('Colleague reply'), 'link opens the exact historical run')
  document.querySelector('button[aria-label="Close"]').click()
  await wait(() => document.querySelector('output[data-search]').dataset.search === '?tab=chat', 'closing releases the linked run and preserves the tab')
  button('Assistant').click()
  await wait(() => button('What is the project waiting for?'), 'ordinary panel returns to the current run')
  result.textContent = 'PASS: assistant loading, empty, errors, retry, scope and shared conversation'
}
test().catch(error => { result.textContent = 'FAIL: ' + error.message })
