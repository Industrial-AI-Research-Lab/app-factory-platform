import {FileSearch} from 'lucide-react'
import {Badge} from '../../ui'
import ReviewCard from '../review/ReviewCard'
import ReviewDecisions from '../review/ReviewDecisions'
import useReviewAction from '../review/useReviewAction'
import {briefResult} from '../review/reviewPayload'
import {isPending} from '../review/reviewStatus'
import {Facts, MALFORMED, Section, TextList, malformed, plainText, textOf, textsOf} from './researchParts'
import {SEARCH_TOPICS, labelOf} from './researchLabels.js'

const DECISIONS = ['approve', 'revise', 'reject']

function period(brief) {
  if (malformed(brief.start_date) || malformed(brief.end_date)) return MALFORMED
  const start = textOf(brief.start_date), end = textOf(brief.end_date)
  if (start && end) return `${start} — ${end}`
  if (start) return `с ${start}`
  if (end) return `по ${end}`
  return 'не ограничено'
}

function ChipRow({items, empty}) {
  if (items == null || (Array.isArray(items) && !items.length)) return empty
  const values = textsOf(items)
  if (!Array.isArray(items) || values.length !== items.length) return MALFORMED
  return <span className="flex flex-wrap gap-1.5">{values.map((value, index) => <Badge key={index}>{value}</Badge>)}</span>
}

export default function BriefReview({projectId, message, refetchMessages}) {
  const result = briefResult(message.data), brief = result.brief
  const action = useReviewAction({projectId, message, refetchMessages})
  const author = textOf(message.data.agent_result?.agent_display_name)
  return <ReviewCard icon={FileSearch} title="Постановка исследования" subtitle={author && `Подготовил агент: ${author}`}
    message={message} decisions={DECISIONS} json={result}
    controls={isPending(message) && <ReviewDecisions action={action} data={message.data} decisions={DECISIONS}
      approveLabel="Утвердить и начать поиск" refineLabel="Что изменить в постановке"/>}>
    <Facts rows={[
      ['Вопрос', plainText(brief.query, 'не указан')],
      ['Режим поиска', malformed(brief.topic) ? MALFORMED : labelOf(SEARCH_TOPICS, brief.topic, 'не указан')],
      ['Период', period(brief)],
      ['Включённые домены', <ChipRow key="include" items={brief.include_domains} empty="не ограничены"/>],
      ['Исключённые домены', <ChipRow key="exclude" items={brief.exclude_domains} empty="нет"/>],
      ['Форматы', <ChipRow key="formats" items={brief.formats} empty="не указаны"/>],
    ]}/>
    <Section title="Допущения и ограничения">
      <TextList items={result.limitations} empty="Допущения и ограничения не записаны"/>
    </Section>
  </ReviewCard>
}
