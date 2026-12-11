import { useEffect, useId, useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import Button from '../ui/Button'
import { maskBrand } from '../../utils/brand'
import { ranLabel } from '../../utils/projectLaunch'
import { answerExcerpt, failureSummary, spendLabel } from './projectOutcome'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { useTranslation } from '../../localization/useTranslation'

const LINK_BUTTON = 'text-sm font-medium text-info underline-offset-2 hover:underline'
const BODY = 'mt-2 max-w-[70ch] text-sm'
const MARKDOWN_BLOCK = /^\s*(#{1,6}\s|\||```|~~~|[-*+]\s|\d+[.)]\s|>)/m

function answerHasMore(answer, excerpt) {
  return excerpt.endsWith('…') || MARKDOWN_BLOCK.test(answer)
}

// `paused` keeps the last measurement while the text is expanded, so Show less isn't unmounted and doesn't drop focus.
function useClamped(ref, { watch, paused = false }) {
  const [clamped, setClamped] = useState(false)

  useEffect(() => {
    const element = ref.current
    if (paused || !element || typeof ResizeObserver === 'undefined') return undefined
    const measure = () => setClamped(element.scrollHeight > element.clientHeight + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, watch, paused])

  return clamped
}

function Request({ text }) {
  const t = useTranslation()
  const textId = useId()
  const textRef = useRef(null)
  const [expanded, setExpanded] = useState(false)
  const clamped = useClamped(textRef, { watch: text, paused: expanded })

  return (
    <div className="mb-5 border-b border-hairline pb-5">
      <p className="text-xs font-medium text-ash">{t('projects.outcome.request')}</p>
      <p id={textId} ref={textRef} className={`${BODY} whitespace-pre-line text-ink [overflow-wrap:anywhere]${expanded ? '' : ' line-clamp-3'}`}>{text}</p>
      {(clamped || expanded) && (
        <button type="button" aria-expanded={expanded} aria-controls={textId} onClick={() => setExpanded((open) => !open)} className={`mt-2 ${LINK_BUTTON}`}>
          {t(expanded ? 'projects.outcome.showLess' : 'projects.outcome.showMore')}
        </button>
      )}
    </div>
  )
}

function AnswerLead({ answer, heading, onReadAnswer }) {
  const t = useTranslation()
  const excerpt = answerExcerpt(answer)
  const excerptRef = useRef(null)
  const clamped = useClamped(excerptRef, { watch: excerpt })

  return (
    <>
      {heading(t('projects.outcome.answer'))}
      <p ref={excerptRef} className={`${BODY} line-clamp-4 text-ink`}>{excerpt || t('projects.outcome.answerReady')}</p>
      {(!excerpt || clamped || answerHasMore(answer, excerpt)) && (
        <button type="button" onClick={onReadAnswer} className={`mt-3 ${LINK_BUTTON}`}>{t('projects.outcome.readAnswer')}</button>
      )}
    </>
  )
}

function PhaseLine({ project, progress, onShowPlan }) {
  const t = useTranslation()
  const phase = String(project?.current_phase || '').trim()
  const phaseName = maskBrand(phase.replace(/_/g, ' '))
  const label = phase ? t('projects.outcome.phase', {
    phase: t(`projects.phases.${phase}`, { defaultValue: phaseName.charAt(0).toUpperCase() + phaseName.slice(1) }),
  }) : t('projects.outcome.working')
  if (!(progress?.total > 0)) return <p className={`${BODY} text-ink`}>{label}</p>
  const tasks = t(progress.failed ? 'projects.outcome.progressFailed' : 'projects.outcome.progress', progress)
  return (
    <p className={`${BODY} text-ink`}>
      {`${label} · `}
      <button type="button" onClick={onShowPlan} className={LINK_BUTTON}>{tasks}</button>
    </p>
  )
}

function Lead({ state, project, answer, answerLoad, composerDraft, fileCount, progress, pendingApproval, failure, stoppedReason, headingId, onReadAnswer, onRetryAnswer, onOpenConversation, onShowFiles, onShowPlan, onReviewApproval }) {
  const t = useTranslation()
  const heading = (text) => <h2 id={headingId} className="text-base font-medium text-ink">{text}</h2>

  if (state === 'waiting') {
    return (
      <>
        {heading(t('projects.outcome.waiting'))}
        <p className={`${BODY} text-ink`}>{maskBrand(pendingApproval?.content) || t('projects.outcome.approval')}</p>
        <Button className="mt-4" onClick={onReviewApproval}>{t('projects.outcome.review')}</Button>
      </>
    )
  }
  if (state === 'failed') {
    return (
      <>
        {heading(t('projects.outcome.failed'))}
        <p className={`${BODY} text-ink`}>{[failureSummary(failure, t), t('projects.outcome.nextStep')].filter(Boolean).join(' ')}</p>
        {failure?.detail && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium text-graphite">{t('common.technicalDetails')}</summary>
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-hairline bg-canvas p-3 font-mono text-xs text-graphite [overflow-wrap:anywhere]">
              {maskBrand(failure.detail)}
            </pre>
          </details>
        )}
      </>
    )
  }
  if (state === 'cancelled') {
    const reason = String(stoppedReason || '').trim()
    const stoppedText = project?.spend_stopped === true
      ? t('projects.outcome.stoppedBySpendLimit')
      : (reason ? maskBrand(reason) : t('projects.outcome.stoppedBeforeFinish'))
    return (
      <>
        {heading(t('projects.outcome.stopped'))}
        <p className={`${BODY} text-ink`}>{stoppedText}</p>
        {answer && <button type="button" onClick={onReadAnswer} className={`mt-3 ${LINK_BUTTON}`}>{t('projects.outcome.lastAnswer')}</button>}
      </>
    )
  }
  if (state === 'ready') {
    return (
      <>
        {heading(t('projects.outcome.ready'))}
        <p className={`${BODY} text-ink`}>
          {t(composerDraft ? 'projects.outcome.restoredDraft' : 'projects.outcome.continueConversation')}
        </p>
        <button type="button" onClick={onOpenConversation} className={`mt-3 ${LINK_BUTTON}`}>{t('projects.outcome.openConversation')}</button>
      </>
    )
  }
  if (state === 'running') {
    return (
      <>
        {heading(t('projects.outcome.running'))}
        <PhaseLine project={project} progress={progress} onShowPlan={onShowPlan} />
        <p className={`${BODY} text-ash`}>{t('projects.outcome.answerWhenFinished')}</p>
      </>
    )
  }
  if (!answer && answerLoad === 'loading') {
    return (
      <>
        {heading(t('projects.outcome.answer'))}
        <p className={`${BODY} text-ash`}>{t('projects.outcome.loadingAnswer')}</p>
      </>
    )
  }
  if (!answer && answerLoad === 'failed') {
    return (
      <>
        {heading(t('projects.outcome.answer'))}
        <p className={`${BODY} text-ink`}>{t('projects.outcome.answerFailed')}</p>
        <button type="button" onClick={onRetryAnswer} className={`mt-3 ${LINK_BUTTON}`}>{t('common.retry')}</button>
      </>
    )
  }
  if (!answer) {
    return (
      <>
        {heading(t('projects.outcome.finished'))}
        <p className={`${BODY} text-ink`}>{t('projects.outcome.noWrittenAnswer')}</p>
        {(fileCount === null || fileCount > 0) && (
          <button type="button" onClick={onShowFiles} className={`mt-3 ${LINK_BUTTON}`}>
            {fileCount === null ? t('projects.outcome.seeFilesUncounted') : t('projects.outcome.seeFiles', { count: fileCount })}
          </button>
        )}
      </>
    )
  }
  return <AnswerLead answer={answer} heading={heading} onReadAnswer={onReadAnswer} />
}

export default function OutcomeBand({
  state,
  project,
  answer,
  answerLoad,
  composerDraft,
  fileCount = 0,
  approvalsDecided = 0,
  progress,
  pendingApproval,
  failure,
  stoppedReason,
  appUrl,
  onReadAnswer,
  onRetryAnswer,
  onOpenConversation,
  onShowFiles,
  onShowPlan,
  onReviewApproval,
}) {
  const t = useTranslation()
  const { formatNumber } = useLocaleFormat()
  const headingId = useId()
  const request = maskBrand(String(project?.user_prompt || '').trim())
  const formatUsd = (value) => formatNumber(value, {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })
  const facts = [
    ranLabel(project, t),
    approvalsDecided > 0 && t('projects.outcome.approvalsDecided', { count: approvalsDecided }),
    spendLabel(project, t, formatUsd),
  ].filter(Boolean)

  return (
    <section aria-labelledby={headingId} className="rounded-lg border border-hairline bg-paper p-5">
      {request && <Request text={request} />}
      <div key={state} className="motion-safe:animate-band-in">
        <Lead
          state={state}
          project={project}
          answer={answer}
          answerLoad={answerLoad}
          composerDraft={composerDraft}
          fileCount={fileCount}
          progress={progress}
          pendingApproval={pendingApproval}
          failure={failure}
          stoppedReason={stoppedReason}
          headingId={headingId}
          onReadAnswer={onReadAnswer}
          onRetryAnswer={onRetryAnswer}
          onOpenConversation={onOpenConversation}
          onShowFiles={onShowFiles}
          onShowPlan={onShowPlan}
          onReviewApproval={onReviewApproval}
        />
        {appUrl && (
          <p className="mt-4 text-sm text-ink">
            {t('projects.outcome.appDeployed')}{' '}
            <a href={appUrl} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 ${LINK_BUTTON}`}>
              {t('projects.outcome.openApp')}
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
          </p>
        )}
        {facts.length > 0 && (
          <ul className="mt-4 space-y-1 text-xs text-ash">
            {facts.map((fact) => <li key={fact}>{fact}</li>)}
          </ul>
        )}
      </div>
    </section>
  )
}
