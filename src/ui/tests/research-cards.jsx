import {useEffect, useState} from 'react'
import {createRoot} from 'react-dom/client'
import AssistantMessage from '../src/components/chat/AssistantMessage'
import ApprovalCardV2 from '../src/components/chat/ApprovalCardV2'
import * as news from '../src/components/chat/research/fixtures/newsMessages.mjs'
import * as knowledge from '../src/components/chat/research/fixtures/knowledgeMessages.mjs'
import {briefApproval} from '../src/components/chat/research/fixtures/briefApproval.mjs'
import '../src/index.css'

const nextSteps = {
  approve: {node_id: 'research_snapshot', type: 'phase', label: 'Live поиск и immutable snapshot'},
  reject: {node_id: 'prepare_brief', type: 'phase', label: 'Постановка исследования'},
  revise: {node_id: 'prepare_brief', type: 'phase', label: 'Постановка исследования'},
}
const brief = (status, runId) => ({...briefApproval, status, run_id: runId, data: {...briefApproval.data, next_steps: nextSteps}})
const recorded = (message, data) => ({...message, data: {...message.data, ...data}})

const stages = [
  news.newsSnapshot, news.newsReview, news.newsFinal, news.newsStoppedWithSnapshot, news.newsStoppedAtExtraction,
  knowledge.collectionBuildFailure, knowledge.knowledgeCollection, knowledge.knowledgeAnalysis, knowledge.knowledgeReportExports,
]
const current = [
  recorded(news.newsReview, {task_type: 'news_review_snapshot', workflow_node_id: 'review_snapshot',
    workflow_node_label: 'Независимый review snapshot',
    next_step: {node_id: 'finalize_news', type: 'phase', label: 'Одна коррекция и canonical result'}}),
  recorded(knowledge.collectionBuildFailure, {task_type: 'knowledge_build_collection', workflow_node_id: 'build_collection',
    workflow_node_label: 'Проверяемые факты и collection',
    next_step: {node_id: 'analyze_collection', type: 'phase', label: 'Два вопроса к одной collection'}}),
]

let approvals = {'run-pending': brief('pending', 'run-pending'), 'run-stale': brief('pending', 'run-stale')}
window.reviewRequests = []
const originalFetch = window.fetch
window.fetch = async (input, options) => {
  const url = String(input)
  if (!url.startsWith('/api/')) return originalFetch(input, options)
  window.reviewRequests.push({url, method: options?.method || 'GET', body: options?.body})
  const runId = new URL(url, location.origin).searchParams.get('run_id')
  if (url.includes('pending-approval')) {
    const approval = approvals[runId]
    const served = runId === 'run-stale' ? {...approval, data: {...approval.data, agent_result: {...approval.data.agent_result, output: {}}}} : approval
    return Response.json({pending_approval: served})
  }
  if (url.includes('/attachments/')) return new Response('fixture file')
  if (options?.method === 'POST') {
    approvals = {...approvals, 'run-pending': {...approvals['run-pending'], status: 'approved'}}
    return Response.json({status: 'success'})
  }
  return Response.json({})
}

function LiveBrief({runId, label}) {
  const [message, setMessage] = useState(approvals[runId])
  return <div data-fixture={label}>
    <ApprovalCardV2 message={message} projectId="project-test" refetchMessages={() => setMessage(approvals[runId])}/>
  </div>
}

function Group({title, children}) {
  return <section className="space-y-6"><h2 className="text-xl font-semibold text-ink">{title}</h2>{children}</section>
}

function App() {
  useEffect(() => {
    document.querySelector('[data-fixture="stale"] .ontology-primary')?.click()
  }, [])
  return <main className="min-h-screen bg-canvas text-ink p-4 sm:p-6"><div className="mx-auto max-w-4xl space-y-10">
    <h1 className="text-2xl font-semibold text-ink">Research cards fixture</h1>
    <Group title="Сохранённые сообщения этапов">
      {stages.map(message => <AssistantMessage key={message.id} message={message} projectId="project-test"/>)}
    </Group>
    <Group title="Сообщения нового формата">
      {current.map(message => <AssistantMessage key={message.id} message={message} projectId="project-test"/>)}
    </Group>
    <Group title="Brief: pending, stale, approved, superseded">
      <LiveBrief runId="run-pending" label="pending"/>
      <LiveBrief runId="run-stale" label="stale"/>
      <ApprovalCardV2 message={briefApproval} projectId="project-test"/>
      <ApprovalCardV2 message={brief('superseded', 'run-old')} projectId="project-test"/>
    </Group>
  </div></main>
}

createRoot(document.getElementById('root')).render(<App/>)
