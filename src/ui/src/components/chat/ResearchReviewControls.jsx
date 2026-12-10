import { useTranslation } from '../../localization/useTranslation'
import { useEffect, useMemo, useState } from 'react'
import { RotateCcw } from 'lucide-react'

import { apiFetch } from '../../utils_api'
import { maskBrand } from '../../utils/brand'
import {
  buildResearchInteractionResponse,
  buildResearchRefineFeedback,
  normalizeResearchPapers,
} from './researchHitlUtils'

const RESEARCH_REVIEW_TYPES = new Set([
  'literature_selection_review',
  'research_answer_review',
])

export function isResearchReviewInteraction(type) {
  return RESEARCH_REVIEW_TYPES.has(String(type || '').trim())
}

export default function ResearchReviewControls({
  data,
  projectId,
  approvalId,
  interactionType,
  onInteractionChange,
  onRefined,
}) {
  const t = useTranslation()
  const papers = useMemo(() => normalizeResearchPapers(data), [data])
  const isLiteratureSelection = interactionType === 'literature_selection_review'
  const paperIds = useMemo(() => papers.map((paper) => paper.id), [papers])
  const [selectedPaperIds, setSelectedPaperIds] = useState(() => papers.map((paper) => paper.id))
  const [downloadSelected, setDownloadSelected] = useState(isLiteratureSelection)
  const [requireSources, setRequireSources] = useState(false)
  const [feedbackText, setFeedbackText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isLiteratureSelection || !paperIds.length) return
    setSelectedPaperIds((prev) => {
      const valid = prev.filter((id) => paperIds.includes(id))
      if (valid.length) return valid
      return paperIds
    })
  }, [isLiteratureSelection, paperIds])

  const selectedPapers = useMemo(
    () => papers.filter((paper) => selectedPaperIds.includes(paper.id)),
    [papers, selectedPaperIds],
  )

  const decision = feedbackText.trim()
    ? 'revise'
    : isLiteratureSelection
      ? 'approve_selected'
      : 'approve'

  const interactionResponse = useMemo(
    () => buildResearchInteractionResponse({
      interactionType,
      decision,
      selectedPaperIds,
      downloadSelected,
      requireSources,
      feedbackText,
    }),
    [decision, downloadSelected, feedbackText, interactionType, requireSources, selectedPaperIds],
  )

  const approvalFeedback = useMemo(
    () => buildResearchRefineFeedback({
      interactionType,
      decision,
      selectedPapers,
      feedbackText,
      downloadSelected,
      requireSources,
    }),
    [decision, downloadSelected, feedbackText, interactionType, requireSources, selectedPapers],
  )

  useEffect(() => {
    if (!onInteractionChange) return
    onInteractionChange({ interactionResponse, approvalFeedback })
  }, [approvalFeedback, interactionResponse, onInteractionChange])

  const togglePaper = (paperId) => {
    setSelectedPaperIds((prev) => (
      prev.includes(paperId)
        ? prev.filter((id) => id !== paperId)
        : [...prev, paperId]
    ))
  }

  const requestChanges = async () => {
    if (submitting || !feedbackText.trim()) return
    setSubmitting(true)
    setError('')
    try {
      const resp = await apiFetch(`/projects/${projectId}/refine/literature`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approval_id: approvalId,
          expected_data: data,
          feedback: approvalFeedback,
          interaction_response: {
            ...interactionResponse,
            decision: 'revise',
          },
        }),
      })
      if (!resp.ok) {
        const text = await resp.text()
        setError(`${resp.status}: ${text}`.slice(0, 300))
        if (onRefined) await onRefined()
        return
      }
      setFeedbackText('')
      if (onRefined) await onRefined()
    } catch (e) {
      setError(String(e))
      if (onRefined) await onRefined()
    } finally {
      setSubmitting(false)
    }
  }

  if (!isResearchReviewInteraction(interactionType)) return null

  return (
    <div className="mb-4 rounded-lg border border-hairline bg-canvas p-4">
      <div className="space-y-3">
        {isLiteratureSelection && papers.length > 0 && (
          <div className="space-y-2">
            {papers.map((paper) => (
              <label
                key={paper.id}
                className="flex items-start gap-3 rounded-md border border-hairline bg-paper px-3 py-2 text-sm text-ink"
              >
                <input
                  type="checkbox"
                  checked={selectedPaperIds.includes(paper.id)}
                  onChange={() => togglePaper(paper.id)}
                  className="mt-1 h-4 w-4 rounded border-hairline bg-paper text-info focus:ring-ink"
                />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium text-ink">{maskBrand(paper.title)}</span>
                  <span className="mt-1 block text-xs text-ash">
                    {[paper.year, maskBrand(paper.source), paper.doi].filter(Boolean).join(' | ') || paper.id}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}

        {isLiteratureSelection && (
          <label className="flex items-center gap-2 text-sm text-graphite">
            <input
              type="checkbox"
              checked={downloadSelected}
              onChange={(e) => setDownloadSelected(e.target.checked)}
              className="h-4 w-4 rounded border-hairline bg-paper text-info focus:ring-ink"
            />
            <span>{t('projectsUi.researchReviewControls.useDownloadSelectedPdfsForTheNextSteps')}</span>
          </label>
        )}

        {!isLiteratureSelection && (
          <label className="flex items-center gap-2 text-sm text-graphite">
            <input
              type="checkbox"
              checked={requireSources}
              onChange={(e) => setRequireSources(e.target.checked)}
              className="h-4 w-4 rounded border-hairline bg-paper text-info focus:ring-ink"
            />
            <span>{t('projectsUi.researchReviewControls.askResearchagentToAddOrVerifySources')}</span>
          </label>
        )}

        <textarea
          value={feedbackText}
          onChange={(e) => setFeedbackText(e.target.value)}
          rows={3}
          className="w-full rounded-md border border-control-line bg-paper px-3 py-2 text-sm text-ink"
          placeholder={isLiteratureSelection ? t('projectsUi.researchReviewControls.requestedChangesToLiteratureSearch') : t('projectsUi.researchReviewControls.requestedChangesToResearchAnswer')}
        />

        {error && (
          <div className="rounded-md border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger">
            {maskBrand(error)}
          </div>
        )}

        <button
          type="button"
          onClick={requestChanges}
          disabled={submitting || !feedbackText.trim()}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-action px-4 py-2 text-sm font-medium text-action-fg transition-colors hover:bg-action-hover disabled:cursor-not-allowed disabled:bg-mist disabled:text-ash"
        >
          <RotateCcw className="h-4 w-4" />
          {submitting ? t('projectsUi.planReviewControls.submitting') : t('projectsUi.planReviewControls.requestChanges')}
        </button>
      </div>
    </div>
  )
}
