import { useState } from 'react'
import { useTranslation } from '../../localization/useTranslation'
import { apiRepairDetail, localizeApiError } from '../../localization/apiError'
/**
 * ApprovalCardV2 Component
 * 
 * Renders approval cards for the unified message system.
 * This is a simplified version that works with the new message schema.
 */

import { CheckCircle, XCircle } from 'lucide-react'
import PlanDisplay from '../PlanDisplay'
import OutputDisplay from '../OutputDisplay'
import PlanReviewControls from './PlanReviewControls'
import ResearchReviewControls, { isResearchReviewInteraction } from './ResearchReviewControls'
import ResearchReviewDisplay from './ResearchReviewDisplay'
import AgentResultDisplay from './AgentResultDisplay'
import OntologyReview from './ontology/OntologyReview'
import ManifestReview from './ManifestReview'
import BriefReview from './research/BriefReview'
import CalculatorsReview from './research/CalculatorsReview'
import ReportPublishReview from './ReportPublishReview'
import {reviewKind} from './review/reviewPayload'
import {STATUS_CONFIG} from './review/reviewStatus'
import WorkflowStage from './WorkflowStage.jsx'
import RefineControls from './RefineControls'
import Badge from '../ui/Badge'
import { hasResearchReviewPayload } from './researchHitlUtils'
import { apiFetch, readApiError } from '../../utils_api'
import { maskBrand, maskBrandJson } from '../../utils/brand'
import {HitlCard, DeployDisplay} from './ApprovalLegacyDisplays'

// Stable gate_node_id → renderer map. Keys MUST match the `node["id"]` values
// the workflow engine writes into approval_data.gate_node_id at the gate
// (workflow_engine._handle_approval_gate) and the `deploy` id seeded by
// `orchestrator._seed_deploy_approval` for the post-completion deploy intent.
// These renderers read the reviewed payload out of data.context_snapshot
// (plan/artifacts), so they win for the gates that have an entry; gates
// without one (e.g. gate_req) fall through to the agent_result_review
// contract, then to the raw JSON disclosure. The renderers accept
// `answers`/`onAnswersChanged` but ignore them, keeping the dispatch uniform.
const GATE_RENDERERS = {
  gate_plan: PlanDisplay,
  gate_output: OutputDisplay,
  deploy: DeployDisplay,
}

const REVIEWS = { ontology: OntologyReview, manifest: ManifestReview, brief: BriefReview, publish: ReportPublishReview, calculators: CalculatorsReview }

export default function ApprovalCardV2({ 
  message, 
  onApprove, 
  onReject, 
  projectId,
  reqAnswers = {},
  setReqAnswers,
  refetchMessages
}) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const t = useTranslation()
  const status = message.status || 'pending'
  const subtype = message.subtype || 'unknown'
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.pending
  const Icon = config.icon

  const kind = reviewKind(message.data)
  if (kind) {
    const Review = REVIEWS[kind]
    return <Review key={JSON.stringify([message.status, message.data])} projectId={projectId} message={message} refetchMessages={refetchMessages}/>
  }

  const gateNodeId = typeof message.data?.gate_node_id === 'string' ? message.data.gate_node_id : ''
  const interactionType = message.data?.interaction_schema?.type
  if (gateNodeId.startsWith('hitl_') && status === 'pending') {
    return (
      <HitlCard message={message} projectId={projectId} refetchMessages={refetchMessages} />
    )
  }

  const typeLabel = t(`projectsUi.approval.type.${subtype}`, { defaultValue: maskBrand(subtype.charAt(0).toUpperCase() + subtype.slice(1)) })
  const version = message.data?.version
  const header = t(`projectsUi.approval.header.${Object.hasOwn(STATUS_CONFIG, status) ? status : 'pending'}`, { type: typeLabel })

  const handleApprove = async () => {
    if (submitting) return
    setSubmitting(true)
    setError('')
    try {
      // If requirements with answers, submit them first
      if (subtype === 'requirements' && reqAnswers && Object.keys(reqAnswers).length > 0) {
        const answersText = Object.entries(reqAnswers)
          .map(([q, a]) => `- ${q}: ${a}`)
          .join('\n')
        
        const response = await apiFetch(`/projects/${projectId}/refine/requirements`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            feedback: `User answers to requirements questions:\n${answersText}`,
            current_data: message.data,
            expected_data: message.data,
            approval_id: message.data?.approval_id,
            answers: reqAnswers
          })
        })
        if (!response.ok) {
          const failure = await readApiError(response)
          setError(apiRepairDetail(failure, 404, 409) || localizeApiError(t, failure))
          return
        }
        if (setReqAnswers) setReqAnswers({})
        return
      }
      const result = onApprove && await onApprove(message)
      if (result?.ok === false) setError(result.error)
    } catch {
      setError(t('projectsUi.approval.outcomeUnknown'))
    } finally {
      if (refetchMessages) await refetchMessages()
      setSubmitting(false)
    }
  }

  const handleReject = async () => {
    if (submitting) return
    setSubmitting(true)
    setError('')
    try {
      const result = onReject && await onReject(message)
      if (result?.ok === false) setError(result.error)
    } catch { setError(t('projectsUi.approval.outcomeUnknown')) }
    finally {
      if (refetchMessages) await refetchMessages()
      setSubmitting(false)
    }
  }

  return (
    <div className={`rounded-xl p-6 border ${config.bgClass}`}>
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Icon className={`w-5 h-5 ${config.iconClass}`} />
        <h3 className={`text-base font-semibold ${config.headerClass}`}>
          {header}
        </h3>
        {Number.isInteger(version) && version >= 1 && <Badge>{t('projectsUi.approval.version', { version })}</Badge>}
      </div>

      <WorkflowStage data={message.data} decisions={['approve', 'reject', ...(message.data?.next_steps && Object.hasOwn(message.data.next_steps, 'revise') ? ['revise'] : [])]} />
      {error && <p role="alert" className="mb-3 text-sm text-danger break-words">{maskBrand(error)}</p>}
      {status === 'pending' && interactionType === 'agent_result_review' && message.data?.next_steps && Object.hasOwn(message.data.next_steps, 'revise') && (
        <RefineControls data={message.data} projectId={projectId} subtype={subtype} onRefined={refetchMessages} />
      )}

      {/* Description */}
      {message.content && (
        <p className="text-sm text-graphite mb-4">
          {maskBrand(message.content)}
        </p>
      )}

      {/* Data Display */}
      {message.data && (
        <div className="mb-4">
          {(() => {
            // Dispatch on the workflow node id, not on the subtype string.
            // `subtype` carries the human gate_label ("Review output") which is
            // workflow-author-controlled and locale-variable; `gate_node_id` is
            // the stable identifier the workflow engine attaches to every
            // approval payload. Specialised renderers (plan/output/deploy) take
            // priority for the gates that have one.
            const Renderer = GATE_RENDERERS[(message.data.gate_node_id || '').toString().toLowerCase()]
            if (Renderer) {
              return (
                <Renderer
                  data={message.data}
                  answers={reqAnswers}
                  onAnswersChanged={setReqAnswers}
                />
              )
            }
            // Research gates vary their node id per workflow, so dispatch on
            // interaction_schema.type (stable) instead of gate_node_id.
            if (isResearchReviewInteraction(interactionType) && hasResearchReviewPayload(message.data)) {
              return <ResearchReviewDisplay data={message.data} />
            }
            // Persistent phase gates without a specialised renderer (e.g.
            // gate_req) emit the typed agent_result_review contract
            // (workflow_engine.build_approval_data) with the reviewed payload
            // under data.agent_result.output. Render that instead of dropping
            // to the raw JSON disclosure — gate_req previously resolved to
            // RequirementsDisplay, which reads the now-absent top-level
            // data.requirements (it moved under data.context_snapshot) and so
            // showed an empty "No requirements data available" card over a
            // payload that was actually present.
            if (message.data.interaction_schema?.type === 'agent_result_review' && message.data.agent_result) {
              return <AgentResultDisplay data={message.data} />
            }
            return (
              <details>
                <summary className="cursor-pointer text-sm text-info hover:underline mb-2">
                  {t('projectsUi.approval.viewData', { type: typeLabel })}
                </summary>
                <pre className="text-xs bg-canvas text-graphite p-4 rounded-lg overflow-auto max-h-64 border border-hairline">
                  {maskBrandJson(Object.fromEntries(Object.entries(message.data).filter(([key]) => key !== 'refine_state')))}
                </pre>
              </details>
            )
          })()}
        </div>
      )}

      {/* Plan review: per-task removal checklist + text feedback, alongside
          the generic Approve/Reject below (PlanReviewControls only submits
          "request changes" — it has no approve action of its own). */}
      {status === 'pending' && interactionType === 'plan_review' && (
        <PlanReviewControls
          onRefined={refetchMessages}
          data={message.data}
          projectId={projectId}
          approvalId={message.data?.approval_id}
        />
      )}

      {/* Actions for pending */}
      {status === 'pending' && (
        isResearchReviewInteraction(interactionType) ? (
          <ResearchReviewControls
            onRefined={refetchMessages}
            data={message.data}
            projectId={projectId}
            approvalId={message.data?.approval_id}
            interactionType={interactionType}
          />
        ) : (
          <div className={`flex gap-3 pt-4 border-t ${config.borderClass}`}>
            <button
              onClick={handleApprove}
              disabled={submitting}
              className="flex-1 inline-flex items-center justify-center gap-2 bg-action hover:bg-action-hover text-action-fg px-4 py-2.5 rounded-lg font-medium transition-colors"
            >
              <CheckCircle className="w-4 h-4" />
              {t('projectsUi.approvalCardV2.approveContinue')}
            </button>
            <button
              onClick={handleReject}
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 bg-paper border border-hairline hover:bg-mist-soft text-graphite px-4 py-2.5 rounded-lg font-medium transition-colors"
            >
              <XCircle className="w-4 h-4" />
              {t('projectsUi.approvalCardV2.reject')}
            </button>
          </div>
        )
      )}

      {/* Status footer for resolved */}
      {status !== 'pending' && (
        <div className={`pt-4 border-t ${config.borderClass}`}>
          <p className={`text-sm font-medium ${status === 'approved' ? 'text-success' : ['superseded', 'cancelled'].includes(status) ? 'text-ash' : 'text-danger'}`}>
            {status === 'approved'
              ? t('projectsUi.approvalCardV2.thisApprovalWasAcceptedAndTheWorkflowContinued')
              : status === 'superseded'
              ? t('projectsUi.approvalCardV2.thisWasReplacedByANewerVersionBelow')
              : status === 'cancelled' ? t('projectsUi.approvalCardV2.cancelled') : t('projectsUi.approvalCardV2.thisApprovalWasRejected')
            }
          </p>
        </div>
      )}
    </div>
  )
}
