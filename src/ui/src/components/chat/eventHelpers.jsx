import { CheckCircle, XCircle, AlertTriangle, Clock, Loader, Brain, Wrench } from 'lucide-react'
import { incompleteReplyLabel, isIncompleteReplyNotice } from '../../utils/incompleteReply'

export const findTaskName = (id, project) => {
  try {
    if (!id) return 'unknown task'
    const list = project?.plan?.tasks || []
    const t = list.find(x => x.task_id === id)
    return (t?.description || t?.name || id)
  } catch {
    return id || 'task'
  }
}

export const taskTitle = (d, project) => {
  const map = {
    gather_requirements: 'Gather project requirements from user',
    answer_questions: 'Answer requirements questions automatically',
    create_plan: 'Create hierarchical task breakdown',
    coding: 'Implement task',
    qa: 'Validate implementation',
    testing: 'Run tests',
  }
  return d?.task_description || findTaskName(d?.task_id, project) || map[d?.task_type] || 'Task'
}

export const summarizeEvent = (evt, project, t) => {
  const type = evt?.type || ''
  const data = evt?.data || {}
  const name = () => data.task_description || (
    data.task_id ? findTaskName(data.task_id, project) : t('projectsUi.eventSummary.task')
  )
  const agent = data.agent_display_name || data.agent_id
  const tool = data.name || data.tool_name || data.tool || data.tool_id || t('projectsUi.traceTab.legend.amber')
  const error = data.error || data.message
  const confidence = typeof data.confidence === 'number'
    ? t('projectsUi.eventSummary.confidence', { score: data.confidence })
    : ''

  if (type === 'project_started') return t('projectsUi.eventSummary.projectStarted')
  if (type === 'container_created') {
    return data.environment_id
      ? t('projectsUi.eventSummary.containerReady', { id: data.environment_id })
      : t('projectsUi.eventSummary.containerPrepared')
  }
  if (type === 'task_attempt') {
    const attempt = data.attempt ? t('projectsUi.eventSummary.attempt', { attempt: data.attempt }) : ''
    const by = agent ? t('projectsUi.eventSummary.byAgent', { agent }) : ''
    return t('projectsUi.eventSummary.taskAttempt', { name: name(), attempt, by })
  }
  if (type === 'task_completed') {
    const by = agent ? t('projectsUi.eventSummary.byAgent', { agent }) : ''
    return t('projectsUi.eventSummary.taskCompleted', { name: name(), by })
  }
  if (type === 'task_failed') {
    return t('projectsUi.eventSummary.taskFailed', { name: name(), details: error ? ' – ' + String(error).slice(0, 80) : '' })
  }
  if (type === 'auction_started') return t('projectsUi.eventSummary.collectingBids')
  if (type === 'auction_completed') {
    const winner = data.winner_display_name || data.winner_id || t('projectsUi.traceNode.agent')
    return t('projectsUi.eventSummary.auctionComplete', { name: name(), agent: data.winner_type ? winner + ' (' + data.winner_type + ')' : winner, confidence })
  }
  if (type === 'auction_bid_started') return t('projectsUi.eventSummary.bidStarted', { agent: agent || t('projectsUi.traceNode.agent'), name: name() })
  if (type === 'auction_bid_completed') return t('projectsUi.eventSummary.bidCompleted', { agent: agent || t('projectsUi.traceNode.agent'), name: name(), confidence })
  if (type === 'auction_bid_timeout') return t('projectsUi.eventSummary.bidTimeout', { agent: agent || t('projectsUi.traceNode.agent'), name: name() })
  if (type === 'auction_bid_failed') {
    return t('projectsUi.eventSummary.bidFailed', {
      agent: agent || t('projectsUi.traceNode.agent'), name: name(),
      details: error ? ' – ' + String(error).slice(0, 80) : '',
    })
  }
  if (type === 'auction_best_bid') return t('projectsUi.eventSummary.bestBid', { agent: agent || t('projectsUi.traceNode.agent'), confidence })

  if (type.startsWith('phase.')) {
    const [, phase = '', state] = type.split('.')
    const label = t('projects.phases.' + phase, { defaultValue: phase })
    if (state === 'started') return t('projectsUi.eventSummary.phaseStarted', { phase: label })
    if (state === 'completed') return t('projectsUi.eventSummary.phaseCompleted', { phase: label })
    if (state === 'failed') return t('projectsUi.eventSummary.phaseFailed', { phase: label })
  }
  if (type === 'agent.streaming.thinking.delta' || type === 'agent.streaming.thinking.done') {
    return data.thinking_time
      ? t('projectsUi.thinkingBlock.thoughtFor', { seconds: Math.round(data.thinking_time) })
      : t('projectsUi.agentInvocationInspector.thinking')
  }
  if (type === 'tool_executed' || type === 'agent.streaming.tool_call.start' || type === 'agent.streaming.tool_call.executing') {
    const params = data.arguments || data.params || {}
    const primary = params.path || params.file_path || params.command || params.pattern || params.Url || params.url
    const action = typeof primary === 'string' && primary ? ' (' + primary.slice(0, 60) + ')' : ''
    const key = type === 'tool_executed'
      ? 'projectsUi.eventSummary.toolExecuted'
      : type === 'agent.streaming.tool_call.start'
        ? 'projectsUi.eventSummary.toolCalling'
        : 'projectsUi.eventSummary.toolExecuting'
    return t(key, { tool, action })
  }
  if (type === 'agent.streaming.tool_call.result') {
    return t(data.status === 'error' ? 'projectsUi.eventSummary.toolFailed' : 'projectsUi.eventSummary.toolCompleted', { tool })
  }
  if (type === 'agent.streaming.tool_call.error') {
    return t('projectsUi.eventSummary.toolError', { tool, error: error ? String(error).slice(0, 120) : t('projectsUi.chatError.unknown') })
  }
  if (type === 'agent.streaming.error') {
    const round = data.round != null ? t('projectsUi.eventSummary.roundContext', { round: data.round }) : ''
    return t('projectsUi.eventSummary.streamError', { round, error: error ? String(error).slice(0, 120) : t('projectsUi.chatError.unknown') })
  }
  const incompleteReply = incompleteReplyLabel(type, data, t)
  if (incompleteReply) return incompleteReply
  if (type === 'agent.streaming.round.retry') return t('projectsUi.liveActivity.providerRetryWaitingForNextStreamAttempt')

  const gate = data.gate_type || data.approval_type || data.type
    || (data.approval_id && String(data.approval_id).split('_').pop()) || t('projectsUi.eventSummary.review')
  if (type === 'approval_requested' || type === 'approval_updated') {
    return t('projectsUi.eventSummary.awaitingApproval', { gate })
  }
  if (type === 'approval_given') {
    const decision = String(data.status || data.decision || (data.approved === false ? 'rejected' : 'approved'))
    return t('projectsUi.eventSummary.approvalGiven', {
      gate,
      decision: t('projectsUi.eventSummary.decision.' + decision, { defaultValue: decision }),
    })
  }
  if (type === 'intent_routing_started') {
    return data.pending_approval_type
      ? t('projectsUi.eventSummary.processingFeedback', { gate: data.pending_approval_type })
      : t('projectsUi.eventSummary.processingMessage')
  }
  return type.replace(/_/g, ' ').replace(/\./g, ' → ')
}

export const iconForEvent = (evt) => {
  const t = evt?.type || ''
  if (t === 'project_started') return <CheckCircle className="w-4 h-4 text-success" />
  if (t === 'approval_requested') return <Clock className="w-4 h-4 text-warning" />
  if (t === 'approval_updated') return <AlertTriangle className="w-4 h-4 text-warning" />
  if (isIncompleteReplyNotice(t, evt?.data)) return <AlertTriangle className="w-4 h-4 text-warning" />
  if (t === 'approval_given') {
    if (evt?.data?.status === 'rejected') return <XCircle className="w-4 h-4 text-danger" />
    if (evt?.data?.status === 'approved') return <CheckCircle className="w-4 h-4 text-success" />
    return <Clock className="w-4 h-4 text-ash" />
  }
  if (t === 'container_created') return <CheckCircle className="w-4 h-4 text-success" />
  if (t === 'auction_rejected') return <XCircle className="w-4 h-4 text-ash" />
  if (t === 'auction_best_bid') return <Clock className="w-4 h-4 text-ash" />
  if (t === 'task_attempt') return <Loader className="w-4 h-4 text-info animate-spin" />
  if (t === 'task_completed') return <CheckCircle className="w-4 h-4 text-success" />
  if (t === 'task_failed') return <XCircle className="w-4 h-4 text-danger" />
  if (t === 'tool_executed') return <CheckCircle className="w-4 h-4 text-success" />
  if (t === 'intent_routing_started') return <Loader className="w-4 h-4 text-info animate-spin" />
  if (t.endsWith('.started')) return <Clock className="w-4 h-4 text-info" />
  if (t === 'auction_started' || t === 'auction_bid_started') return <Clock className="w-4 h-4 text-info" />
  // Streaming events for thinking models
  if (t.includes('thinking')) return <Brain className="w-4 h-4 text-violet" />
  if (t.includes('tool_call')) return <Wrench className="w-4 h-4 text-info" />
  if (t.includes('text.delta') || t.includes('text.done')) return <Loader className="w-4 h-4 text-success animate-spin" />
  if (t.includes('failed') || t.includes('error')) return <XCircle className="w-4 h-4 text-danger" />
  if (t.includes('completed') || t.includes('approved')) return <CheckCircle className="w-4 h-4 text-success" />
  return <Clock className="w-4 h-4 text-ash" />
}

export const labelClassForEvent = (evt) => {
  const t = evt?.type || ''
  if (t === 'approval_given') {
    if (evt?.data?.status === 'rejected') return 'text-danger'
    if (evt?.data?.status === 'approved') return 'text-success'
    return 'text-ink'
  }
  if (t === 'approval_requested') return 'text-warning'
  if (isIncompleteReplyNotice(t, evt?.data)) return 'text-warning'
  if (t === 'task_attempt') return 'text-info'
  if (t.endsWith('.started') || t.endsWith('_started') || t === 'auction_started' || t === 'auction_bid_started') return 'text-info'
  // Streaming events for thinking models
  if (t.includes('thinking')) return 'text-violet'
  if (t.includes('tool_call')) return 'text-info'
  if (t.includes('text.delta') || t.includes('text.done')) return 'text-success'
  if (t === 'task_completed' || t.includes('completed') || t.includes('approved')) return 'text-success'
  if (t === 'task_failed' || t.includes('failed') || t.includes('error')) return 'text-danger'
  if (t === 'auction_rejected' || t === 'auction_best_bid') return 'text-graphite'
  return 'text-ink'
}

export const condenseRecentEvents = (recentEvents) => {
  if (!recentEvents || recentEvents.length === 0) return []
  const latest = new Map()
  const prio = (t) => t === 'approval_given' ? 3 : (t === 'approval_updated' ? 2 : (t === 'approval_requested' ? 1 : 0))
  for (let i = recentEvents.length - 1; i >= 0; i -= 1) {
    const e = recentEvents[i]
    const t = e?.type || ''
    let key = t
    if (t === 'approval_requested' || t === 'approval_updated' || t === 'approval_given') {
      const d = e?.data || {}
      const gate = d.approval_id ? String(d.approval_id).split('_').pop() : (d.type || d.approval_type || '')
      key = `approval:${gate || 'unknown'}`
    }
    if (t.startsWith('phase.')) {
      const segs = t.split('.')
      key = `${segs[0]}.${segs[1]}`
    }
    if (!latest.has(key)) {
      latest.set(key, e)
    } else {
      const existing = latest.get(key)
      const existingType = existing?.type || ''
      if (t.startsWith('phase.') && t.endsWith('.completed') && existingType.endsWith('.started')) {
        latest.set(key, e)
      }
      if ((t === 'approval_requested' || t === 'approval_updated' || t === 'approval_given')) {
        if (prio(t) > prio(existingType)) {
          latest.set(key, e)
        }
      }
    }
    if (latest.size >= 12) break
  }
  return Array.from(latest.values()).slice(0, 5)
}

// approval_updated is treated as a wait state alongside approval_requested:
// the BE emits approval_updated when an approval's content is REFRESHED
// (e.g. planner refined the plan after user feedback) — the gate is still
// pending, the user still needs to act. Without including it here, phase 1
// of currentItem couldn't return the latest approval state when the gate
// content was refined, so after a re-plan the bottom strip fell through to
// stale task_attempt / phase.X.started events instead of saying "Awaiting
// approval" with a fresh timer — verified on project 2bbc159e where the
// strip read "Task: Re-plan based on user feedback attempt 1 [52s]" even
// though approval_updated had fired 39s prior and the revised plan was
// already visible above.
export const isApprovalWait = (e) => {
  const t = e?.type
  return t === 'approval_requested' || t === 'approval_updated'
}
export const isCompleted = (e) => ((e?.type || '').includes('completed') || (e?.type === 'approval_given'))
export const isInProgress = (e) => {
  const t = e?.type || ''
  if (isApprovalWait(e)) return false
  if (t === 'task_attempt') return true
  if (t.endsWith('.started') || t.endsWith('_started')) return true
  if (t === 'auction_started' || t === 'auction_bid_started') return true
  return false
}
