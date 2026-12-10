import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { Bot, ExternalLink, FileText, MessageSquare, Route } from 'lucide-react'
import { maskBrand } from '../../utils/brand'

import {
  getResearchAnswer,
  getResearchQuestion,
  getResearchRoute,
  normalizeResearchPapers,
} from './researchHitlUtils'

export default function ResearchReviewDisplay({ data }) {
  const t = useTranslation()
  const { formatNumber } = useLocaleFormat()
  const question = getResearchQuestion(data)
  const answer = getResearchAnswer(data)
  const route = getResearchRoute(data)
  const papers = normalizeResearchPapers(data)
  const hasAnswerContent = Boolean(answer || papers.length > 0)

  return (
    <div className="space-y-4">
      {question && (
        <section className="rounded-lg border border-hairline bg-canvas p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
            <MessageSquare className="h-4 w-4 text-info" />
            <span>{t('projectsUi.researchReviewDisplay.question')}</span>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-6 text-ink">{maskBrand(question)}</p>
        </section>
      )}

      {hasAnswerContent && (
        <section className="rounded-lg border border-hairline bg-canvas p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
            <Bot className="h-4 w-4 text-info" />
            <span>{t('projectsUi.researchReviewDisplay.response')}</span>
          </div>
          {answer && (
            <p className="whitespace-pre-wrap text-sm leading-6 text-ink">{maskBrand(answer)}</p>
          )}
          {papers.length > 0 && (
            <div className={answer ? 'mt-4 space-y-2' : 'space-y-2'}>
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <FileText className="h-4 w-4 text-success" />
                <span>{t('projectsUi.researchReviewDisplay.papers')}</span>
                <span className="text-xs font-normal text-ash">({formatNumber(papers.length)})</span>
              </div>
              <div className="space-y-2">
                {papers.map((paper) => (
                  <article
                    key={paper.id}
                    className="rounded-lg border border-hairline bg-canvas px-3 py-2"
                  >
                    <div className="text-sm font-medium leading-5 text-ink">{maskBrand(paper.title)}</div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ash">
                      {paper.year && <span>{paper.year}</span>}
                      {paper.authors && <span>{maskBrand(paper.authors)}</span>}
                      {paper.source && <span>{maskBrand(paper.source)}</span>}
                      {paper.citedByCount && <span>{t('projectsUi.researchReviewDisplay.citations', { count: paper.citedByCount })}</span>}
                      {paper.doi && <span>DOI: {paper.doi}</span>}
                      {paper.storageRef && <span>S3: {maskBrand(paper.storageRef)}</span>}
                    </div>
                    {paper.summary && (
                      <p className="mt-2 text-xs leading-5 text-graphite">{maskBrand(paper.summary)}</p>
                    )}
                    {paper.pdfUrl && (
                      <a
                        href={paper.pdfUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-xs text-info hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        {t('projectsUi.researchReviewDisplay.open')}
                      </a>
                    )}
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {route.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-graphite">
          <Route className="h-4 w-4 text-ash" />
          {route.map((item) => (
            <span key={item} className="rounded-full border border-hairline bg-mist px-2 py-1">
              {maskBrand(item)}
            </span>
          ))}
        </div>
      )}

      {!hasAnswerContent && (
        <div className="rounded-lg border border-hairline bg-canvas p-4 text-sm text-graphite">
          {t('projectsUi.researchReviewDisplay.noStructuredResearchResultWasFoundInThisApprovalSnapshot')}
        </div>
      )}
    </div>
  )
}
