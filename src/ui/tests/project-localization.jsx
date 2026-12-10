import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import TraceTab from '../src/components/monitor/TraceTab'
import TaskStatusList from '../src/components/TaskStatusList'
import NotificationCenter from '../src/components/NotificationCenter'
import AskHumanCard from '../src/components/chat/AskHumanCard'
import A2AInputRequiredCard from '../src/components/chat/A2AInputRequiredCard'
import ApprovalCardV2 from '../src/components/chat/ApprovalCardV2'
import { AuthProvider } from '../src/hooks/useAuth'
import useProjectActions from '../src/hooks/useProjectActions'
import { useTranslation } from '../src/localization/useTranslation'
import { PreferencesProvider, usePreferences } from '../src/preferences/PreferencesProvider'
import { notify } from '../src/utils_notify'
import '../src/index.css'

const trace = {
  completeness: { status: 'partial', warnings: ['AppFactory warning'] },
  nodes: [
    { id: 'run', type: 'run', title: 'AppFactory run', run_id: 'AppFactory_run' },
    { id: 'output-a', type: 'output', title: 'Rendered report A', parent_id: 'run', run_id: 'AppFactory_run', details: { artifact_path: 'AppFactory/report-a.txt' } },
    { id: 'output-b', type: 'output', title: 'Rendered report B', parent_id: 'run', run_id: 'AppFactory_run', details: { artifact_path: 'AppFactory/report-b.txt' } },
  ],
  edges: [],
}

let revertFails = false
const approvalErrors = new URLSearchParams(location.search).has('approvalErrors')
let submission
window.fetch = async (input, options) => {
  const path = new URL(typeof input === 'string' ? input : input.url, location.origin).pathname
  if (approvalErrors && options?.method === 'POST') {
    assert(path === `/api/projects/fixture/${submission.endpoint}`, `Unexpected submission path: ${path}`)
    const body = JSON.parse(options.body)
    assert((body.answer ?? body.feedback) === submission.text, `Unexpected submission body: ${options.body}`)
    if (submission.status === 'network') throw new TypeError('Internal network detail')
    return Response.json({ detail: submission.detail }, { status: submission.status })
  }
  if (path === '/api/projects/fixture/execution-trace') return Response.json(trace)
  if (path === '/api/projects/error/execution-trace') return Response.json({ detail: 'AppFactory request failed' }, { status: 503 })
  if (path === '/api/projects/fixture/tasks/task-a/diff') return Response.json({ detail: { code: 'task_changes_unavailable' } }, { status: 409 })
  if (path === '/api/projects/fixture/revert' && options.method === 'POST') {
    return revertFails
      ? Response.json({ detail: 'AppFactory revert failure' }, { status: 409 })
      : Response.json({ workspace_restored: false, workspace_reason: 'restore_failed' })
  }
  return Response.json({})
}

function ApprovalFixture({ approvalId, runId, type = 'plan' }) {
  const t = useTranslation()
  const [pendingApproval, setPendingApproval] = useState({
    subtype: type,
    data: { approval_id: approvalId, run_id: runId, type },
  })
  const { handleApproval } = useProjectActions({
    projectId: 'fixture', pendingApproval, setPendingApproval, setProject: () => {}, t,
  })
  return pendingApproval && <ApprovalCardV2 message={pendingApproval} onApprove={message => handleApproval(true, message)} />
}

function ApprovalErrors() {
  const call = { data: { tool_call_id: 'question', arguments: { question: 'Which report?' } } }
  const hitl = { data: { approval_id: 'question-approval', gate_node_id: 'hitl_report', question: 'Which report?' } }
  return <>
    <section aria-label="Ask human"><AskHumanCard call={call} projectId="fixture" /></section>
    <section aria-label="Ask A2A"><A2AInputRequiredCard call={call} projectId="fixture" /></section>
    <section aria-label="Approval question"><ApprovalCardV2 message={hitl} projectId="fixture" /></section>
    <section aria-label="Run approval"><ApprovalFixture approvalId="run-approval" runId="run" /></section>
    <section aria-label="Project approval"><ApprovalFixture approvalId="project-approval" /></section>
    <section aria-label="Legacy approval"><ApprovalFixture /></section>
    <section aria-label="Stale output"><ApprovalFixture approvalId="output-approval" type="output" /></section>
  </>
}

function Fixture() {
  const { setLocale } = usePreferences()
  return <>
    <button onClick={() => setLocale('ru')}>Русский</button>
    {approvalErrors ? <ApprovalErrors /> : <>
      <section aria-label="Trace fixture"><TraceTab projectId="fixture" /></section>
      <section aria-label="Trace failure"><TraceTab projectId="error" /></section>
      <TaskStatusList project={{ project_id: 'fixture', plan: { tasks: [{ task_id: 'task-a', description: 'Build report', type: 'AppFactory-task' }] } }} />
    </>}
    <NotificationCenter />
  </>
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function waitFor(predicate, message) {
  const deadline = performance.now() + 6000
  let value
  while (!(value = predicate())) {
    if (performance.now() > deadline) throw new Error(message)
    await new Promise(resolve => requestAnimationFrame(resolve))
  }
  return value
}

async function verifyTrace() {
  const section = document.querySelector('[aria-label="Trace fixture"]')
  const search = await waitFor(() => section.querySelector('input[aria-label="Поиск узлов трассировки"]'), 'Missing localized search input')
  assert(section.textContent.includes('Неполная трассировка: AppFactory warning'), 'Partial trace warning was not localized and masked')
  const run = section.querySelector('option[value="AppFactory_run"]')
  assert(run?.textContent.includes('AppFactory run'), 'Raw run identifier or masked display label was lost')

  const errorSection = document.querySelector('[aria-label="Trace failure"]')
  const failure = await waitFor(() => errorSection.querySelector('[role="alert"]'), 'Trace request failure was not shown')
  assert(failure.textContent.includes('Не удалось загрузить трассировку.'), 'Trace request failure was not localized')
  assert(failure.querySelector('details')?.textContent.includes('AppFactory request failed'), 'Trace failure details were not masked')

  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, 'Rendered report')
  search.dispatchEvent(new Event('input', { bubbles: true }))
  const list = await waitFor(() => section.querySelector('[role="listbox"]'), 'Search matches did not appear')
  assert(list.querySelectorAll('[role="option"]').length === 2, 'Expected two search matches')
  const first = list.querySelector('[aria-selected="true"]')
  assert(first, 'The first match was not highlighted')
  const highlightedId = () => section.querySelector('.react-flow__node .ring-4')?.closest('[data-id]')?.dataset.id
  const firstId = await waitFor(highlightedId, 'The first match was not highlighted in the graph')
  const viewport = section.querySelector('.react-flow__viewport')
  const activeNode = section.querySelector(`[data-id="${firstId}"]`)
  const canvas = viewport.closest('.react-flow')
  await waitFor(() => {
    const node = activeNode.getBoundingClientRect()
    const bounds = canvas.getBoundingClientRect()
    return Math.abs(node.x + node.width / 2 - bounds.x - bounds.width / 2) < 2 &&
      Math.abs(node.y + node.height / 2 - bounds.y - bounds.height / 2) < 2
  }, 'Search did not center the active trace node')
  const centered = viewport.style.transform
  section.querySelector('.react-flow__controls-zoomout').click()
  await waitFor(() => viewport.style.transform !== centered, 'Trace zoom did not change the viewport')
  const zoomed = viewport.style.transform
  const minimap = section.querySelector('.react-flow__minimap')
  const heights = () => [...minimap.querySelectorAll('.react-flow__minimap-node')].map(node => node.getAttribute('height')).join(',')
  const originalHeights = heights()
  activeNode.style.minHeight = '120px'
  await waitFor(() => heights() !== originalHeights, 'Trace minimap did not receive the changed node size')
  await new Promise(resolve => setTimeout(resolve, 350))
  assert(viewport.style.transform === zoomed, 'Measuring a trace node moved the viewport away from the user zoom')
  activeNode.style.minHeight = ''
  section.querySelector('[aria-label="Следующее совпадение"]').click()
  await waitFor(() => list.querySelector('[aria-selected="true"]') !== first, 'Next match did not update the selection')
  await waitFor(() => highlightedId() && highlightedId() !== firstId, 'The active match was not highlighted in the graph')
  assert(!section.querySelector('aside'), 'Search opened the details panel')
  section.querySelector('[aria-label="Предыдущее совпадение"]').click()
  await waitFor(() => list.querySelector('[aria-selected="true"]') === first, 'Previous match did not update the selection')
  section.querySelector('[data-id="output-a"]').click()
  const panel = await waitFor(() => section.querySelector('aside'), 'Trace node details did not open')
  assert(panel.textContent.includes('Артефакт: AppFactory/report-a.txt'), 'The artifact label or masked path was missing')
}

async function verifyTask() {
  const task = await waitFor(() => [...document.querySelectorAll('li')].find(node => node.textContent.includes('Build report')), 'Missing task row')
  assert(task.textContent.includes('AppFactory-task'), 'The task type was not masked')
  task.querySelector('[title="Развернуть"]').click()
  await waitFor(() => task.textContent.includes('Изменения недоступны: среда закрыта'), 'The task changes error was not localized by code')
  const revert = task.querySelector('[title="Вернуться к началу задачи"]')
  window.confirm = message => {
    assert(message.startsWith('Вернуться к началу задачи?'), 'The task confirmation was not localized')
    return true
  }
  revert.click()
  await waitFor(() => document.body.textContent.includes('Файлы среды могли восстановиться частично'), 'A partial sandbox restore did not warn')
  revertFails = true
  const alert = Promise.withResolvers()
  window.alert = alert.resolve
  revert.click()
  assert(await alert.promise === 'Не удалось вернуться к началу задачи.', 'The failed task revert did not show a localized error')
}

const sendFailed = 'Не удалось отправить ответ.'
const approvalFailed = 'Не удалось обработать согласование'
const requestFailed = 'Не удалось выполнить запрос. Попробуйте ещё раз.'
const staleVersion = 'Запись изменилась. Обновите её и повторите попытку.'

async function verifyApprovalErrors() {
  for (const [name, endpoint] of [['Ask human', 'human-input/question'], ['Ask A2A', 'a2a-human-input/question']]) {
    const card = document.querySelector(`[aria-label="${name}"]`)
    const answer = card.querySelector('textarea')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(answer, 'The annual report')
    answer.dispatchEvent(new Event('input', { bubbles: true }))
    const submit = card.querySelector('button')
    await waitFor(() => !submit.disabled, `${name} answer is unavailable`)
    for (const [status, detail, expected] of [
      [409, 'Question already answered', 'Question already answered'],
      [409, 'Project is finished', 'Project is finished'],
      [404, 'No such question', 'No such question'],
      [409, { code: 'stale_version', message: 'Internal version detail' }, staleVersion],
      [500, 'Internal service detail', sendFailed],
    ]) {
      submission = { endpoint, status, detail, text: 'The annual report' }
      submit.click()
      await waitFor(() => card.textContent.includes(expected), `${name} did not show ${expected}`)
      if (typeof detail === 'string' && status < 500) {
        assert(card.textContent.includes(sendFailed), `${name} lost the localized action message`)
      }
      assert(!card.textContent.includes('Internal '), `${name} exposed raw error details`)
      assert(answer.value === 'The annual report', `${name} lost the answer after refusal`)
    }
  }

  const question = document.querySelector('[aria-label="Approval question"]')
  const answer = question.querySelector('textarea')
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(answer, 'The annual report')
  answer.dispatchEvent(new Event('input', { bubbles: true }))
  await waitFor(() => !question.querySelector('button').disabled, 'Approval answer is unavailable')

  for (const [name, endpoint, status, detail, title, expected] of [
    ['Approval question', 'approvals/question-approval/resolve', 404, 'Approval not found', sendFailed, 'Approval not found'],
    ['Run approval', 'runs/run/approvals/run-approval/resolve', 409, 'Resume blocked: checkpoint_restore_pending', approvalFailed, 'Resume blocked: checkpoint_restore_pending'],
    ['Project approval', 'approvals/project-approval/resolve', 404, 'Approval not found', approvalFailed, 'Approval not found'],
    ['Legacy approval', 'approve/plan', 409, 'Workflow finalize in progress', approvalFailed, 'Workflow finalize in progress'],
    ['Project approval', 'approvals/project-approval/resolve', 409, { code: 'stale_version', message: 'Internal version detail' }, approvalFailed, staleVersion],
    ['Project approval', 'approvals/project-approval/resolve', 409, '  ', approvalFailed, requestFailed],
    ['Legacy approval', 'approve/plan', 500, 'Internal service detail', approvalFailed, requestFailed],
    ['Run approval', 'runs/run/approvals/run-approval/resolve', 'network', null, approvalFailed, requestFailed],
    ['Stale output', 'approvals/output-approval/resolve', 404, 'Approval not found', approvalFailed, 'Approval not found'],
  ]) {
    submission = { endpoint, status, detail, text: name === 'Approval question' ? 'The annual report' : 'Approved' }
    const card = document.querySelector(`[aria-label="${name}"]`)
    card.querySelector('button').click()
    const notice = await waitFor(() => document.querySelector('[aria-label="Закрыть уведомление"]')?.parentElement, `${name} did not report the response`)
    assert(notice.textContent.includes(title) && notice.textContent.includes(expected), `${name} did not show ${title} / ${expected}`)
    assert(!notice.textContent.includes('Internal '), `${name} exposed raw error details`)
    assert(card.querySelector('button'), `${name} lost the approval after refusal`)
    assert(localStorage.getItem('output_approved_fixture') !== 'true', `${name} recorded a refused approval as successful`)
    notice.querySelector('button').click()
    await waitFor(() => !document.querySelector('[aria-label="Закрыть уведомление"]'), 'Notification did not close')
  }
}

async function verify() {
  createRoot(document.getElementById('root')).render(<AuthProvider><PreferencesProvider><Fixture /></PreferencesProvider></AuthProvider>)
  const switcher = await waitFor(() => [...document.querySelectorAll('button')].find(node => node.textContent === 'Русский'), 'Missing language switch')
  switcher.click()
  await waitFor(() => document.documentElement.lang === 'ru', 'The locale did not change')
  if (approvalErrors) {
    await verifyApprovalErrors()
    document.getElementById('result').textContent = 'PASS: chat answers and approval refusals'
    return
  }
  await verifyTrace()
  await verifyTask()
  notify({ title: 'AppFactory toast', message: 'AppFactory message', ttl: 0 })
  await waitFor(() => document.body.textContent.includes('AppFactory toast') && document.body.textContent.includes('AppFactory message'), 'Notification copy was not masked')
  document.getElementById('result').textContent = 'PASS: localized trace navigation, task actions and notifications'
}

verify().catch(error => { document.getElementById('result').textContent = `FAIL: ${error.message}` })
