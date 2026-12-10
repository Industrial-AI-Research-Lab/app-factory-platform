import {AlertTriangle, CheckCircle2} from 'lucide-react'
import {Badge} from '../../ui'
import {nextStepText, stageLabel} from './researchSteps.js'
import {JsonDisclosure, Section} from './researchParts'
import {NewsFinalStage, NewsReviewStage, NewsSnapshotStage} from './NewsStages'
import {KnowledgeAnalysisStage, KnowledgeCollectionStage} from './KnowledgeStages'
import KnowledgeExtractionStage from './KnowledgeExtractionStage'
import KnowledgeFollowupStage from './KnowledgeFollowupStage'
import {CalculatorProposalsStage, CalculatorsBuiltStage} from './KnowledgeCalculatorStages'
import ReportExportsStage from './ReportExportsStage'
import StageFailure from './StageFailure'

const STAGES = {
  news_snapshot: ['Поиск и снимок источников', NewsSnapshotStage],
  news_review: ['Рецензия снимка источников', NewsReviewStage],
  news_final: ['Итоговый результат новостей', NewsFinalStage],
  report_exports: ['Файлы отчёта', ReportExportsStage],
  knowledge_extraction: ['Извлечение фактов', KnowledgeExtractionStage],
  knowledge_collection: ['Коллекция знаний', KnowledgeCollectionStage],
  knowledge_analysis: ['Анализ коллекции', KnowledgeAnalysisStage],
  knowledge_followup: ['Ответ по коллекции', KnowledgeFollowupStage],
  knowledge_calculator_proposals: ['Проект калькуляторов', CalculatorProposalsStage],
  knowledge_calculators: ['Калькуляторы собраны', CalculatorsBuiltStage],
  stage_failure: ['Этап остановлен', StageFailure],
}

// A chat answer card is not a workflow node: it has no graph position and no
// next step to report, so the step header/footer would only show placeholder
// "not recorded" text.
const CHAT_ANSWER_KINDS = new Set(['knowledge_followup'])

export default function ResearchStageCard({stage, data, projectId}) {
  const [title, Body] = STAGES[stage.kind]
  const stopped = stage.kind === 'stage_failure'
  const isChatAnswer = CHAT_ANSWER_KINDS.has(stage.kind)
  const Icon = stopped ? AlertTriangle : CheckCircle2
  const label = stageLabel(data)
  return <article className="space-y-3 rounded-lg border border-hairline bg-paper p-4 text-ink">
    <header className="flex items-center gap-2">
      <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${stopped ? 'text-warning' : 'text-success'}`}/>
      <h3 className="text-base font-semibold">{title}</h3>
    </header>
    {!isChatAnswer && <Section title="Этап">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`break-words ${label ? 'text-ink' : 'text-ash'}`}>{label || 'Этап не записан в сообщении'}</span>
        <Badge tone={stopped ? 'warning' : 'success'}>{stopped ? 'Остановлен' : 'Выполнен'}</Badge>
      </div>
    </Section>}
    <Body payload={stage.payload} projectId={projectId}/>
    {!isChatAnswer && <Section title="Следующий шаг"><p>{nextStepText(data, stopped)}</p></Section>}
    <JsonDisclosure value={stage.payload}/>
  </article>
}
