import {Globe} from 'lucide-react'
import ReviewCard from './review/ReviewCard'
import ReviewDecisions from './review/ReviewDecisions'
import useReviewAction from './review/useReviewAction'
import {isPending} from './review/reviewStatus'
import {Facts} from './research/researchParts'

const DECISIONS = ['approve', 'reject']

export default function ReportPublishReview({projectId, message, refetchMessages}) {
  const data = message.data
  const action = useReviewAction({projectId, message, refetchMessages})
  return <ReviewCard icon={Globe} title={data.gate_label || 'Публикация HTML-отчёта'} message={message} decisions={DECISIONS}
    controls={isPending(message) && <ReviewDecisions action={action} data={data} decisions={DECISIONS}
      approveLabel="Опубликовать отчёт" rejectLabel="Не публиковать"/>}>
    <p className="text-sm">После утверждения HTML-отчёт проекта станет отдельной веб-страницей; результат и ссылка придут
      следующим сообщением. Без публикации проект завершится, а файлы отчёта останутся в проекте.</p>
    <Facts rows={[['Имя страницы', data.deploy_slug || 'не указано']]}/>
  </ReviewCard>
}
