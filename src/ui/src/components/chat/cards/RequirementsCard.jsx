import { useTranslation } from '../../../localization/useTranslation'
import { CheckCircle2, HelpCircle } from 'lucide-react'
import { truncatePreviewText } from './previewUtils'
import { maskBrand } from '../../../utils/brand'

function formatConfidence(value) {
  if (value == null) return null
  const num = Number(value)
  if (Number.isNaN(num)) return null
  if (num >= 0 && num <= 1) return `${Math.round(num * 100)}%`
  if (num > 1 && num <= 100) return `${Math.round(num)}%`
  return String(value)
}

function readNeedsHumanEntry(item) {
  if (typeof item === 'string') return { question: item, note: '' }
  if (!item || typeof item !== 'object') return { question: String(item), note: '' }
  return {
    question: item.question || item.prompt || 'Needs input',
    note: item.why_needs_human || item.reason || '',
  }
}

function formatClarityScore(value) {
  if (value == null) return null
  const num = Number(value)
  if (Number.isNaN(num)) return String(value)
  if (num >= 0 && num <= 1) return `${Math.round(num * 100)}%`
  return `${Math.round(num)}%`
}

function previewText(value) {
  return maskBrand(truncatePreviewText(value).text)
}

export default function RequirementsCard({ data }) {
  const t = useTranslation()
  const answered = data?.answered_questions || data?.questions_answered_by_ai || []
  const needsHuman = data?.needs_human || data?.questions_needing_human || []
  const analysis = data?.analysis && typeof data.analysis === 'object' ? data.analysis : null
  const questions = Array.isArray(data?.questions) ? data.questions : []
  const status = data?.status

  return (
    <div className="rounded-xl border border-hairline bg-canvas p-4 space-y-4">
      <div className="flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4 text-success" />
        <h3 className="text-sm font-semibold text-ink">{t('projects.phases.requirements')}</h3>
      </div>

      {analysis && (
        <div className="rounded-lg border border-hairline bg-paper p-3">
          <h4 className="text-xs font-semibold text-ink mb-2">{t('projectsUi.requirementsCard.analysis')}</h4>
          <div className="space-y-1 text-xs text-graphite">
            {analysis.project_type && (
              <p>
                <span className="text-ash">{t('projectsUi.requirementsCard.projectType')}</span> {previewText(analysis.project_type)}
              </p>
            )}
            {analysis.clarity_score != null && (
              <p>
                <span className="text-ash">{t('projectsUi.requirementsDisplay.clarity')}</span> {formatClarityScore(analysis.clarity_score)}
              </p>
            )}
            {Array.isArray(analysis.missing_info) && analysis.missing_info.length > 0 && (
              <div className="pt-1">
                <p className="text-ash mb-1">{t('projectsUi.requirementsCard.missingInfo')}</p>
                <ul className="space-y-1">
                  {analysis.missing_info.map((item, index) => (
                    <li key={`missing-${index}`} className="text-graphite">- {previewText(item)}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {questions.length > 0 && (
        <div className="rounded-lg border border-hairline bg-paper p-3">
          <h4 className="text-xs font-semibold text-ink mb-2">{t('projectsUi.requirementsCard.clarifyingQuestions')}</h4>
          <div className="space-y-2">
            {questions.map((question, index) => (
              <div key={`question-${index}`} className="rounded border border-hairline bg-canvas p-2">
                <p className="text-sm text-ink">{previewText(question?.question || String(question))}</p>
                {(question?.category || question?.priority) && (
                  <p className="text-xs text-ash mt-1">
                    {previewText([question?.category, question?.priority].filter(Boolean).join(' - '))}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {answered.length > 0 && (
        <div className="space-y-3">
          {answered.map((item, index) => {
            const confidence = formatConfidence(item?.confidence)
            return (
              <div key={`${item?.question || 'q'}-${index}`} className="rounded-lg border border-hairline bg-paper p-3">
                <p className="text-xs text-graphite">
                  <span className="font-medium text-ink">Q:</span> {previewText(item?.question || 'Unknown question')}
                </p>
                <p className="mt-1 text-sm text-ink whitespace-pre-wrap">{previewText(item?.answer || 'No answer provided')}</p>
                {confidence && (
                  <p className="mt-2 text-xs text-ash">{t('projectsUi.requirementsDisplay.confidence')}{' '}{confidence}</p>
                )}
              </div>
            )
          })}
        </div>
      )}

      {needsHuman.length > 0 && (
        <div className="rounded-lg border border-warning-line bg-warning-soft p-3">
          <div className="flex items-center gap-2 mb-2">
            <HelpCircle className="w-4 h-4 text-warning" />
            <h4 className="text-xs font-semibold text-warning">{t('projectsUi.requirementsCard.needsHumanInput')}</h4>
          </div>
          <ul className="space-y-2">
            {needsHuman.map((item, index) => {
              const entry = readNeedsHumanEntry(item)
              return (
                <li key={`${entry.question}-${index}`} className="text-xs text-warning">
                  <p>{previewText(entry.question)}</p>
                  {entry.note && <p className="text-xs text-warning">{previewText(entry.note)}</p>}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {status && (
        <p className="text-xs text-ash uppercase tracking-wide">{t('projectsUi.approvalCardV2.status')}{' '}{previewText(status)}</p>
      )}

      {!analysis && questions.length === 0 && answered.length === 0 && needsHuman.length === 0 && (
        <p className="text-xs text-ash">{t('projectsUi.requirementsCard.noRequirementsFieldsFoundInThisPayload')}</p>
      )}
    </div>
  )
}
