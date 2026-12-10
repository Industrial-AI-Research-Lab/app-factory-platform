import { Copy, FileText } from 'lucide-react'
import Button from '../ui/Button'
import EmptyState from '../ui/EmptyState'
import LoadingState from '../ui/LoadingState'
import Markdown from '../ui/Markdown'
import Panel from '../ui/Panel'
import { AssistantMessageContent } from '../chat/AssistantMessage'
import { detectCardType } from '../chat/cards/messageCardDetection'
import { maskBrand } from '../../utils/brand'
import { formatProjectTime } from '../../utils/projectLaunch'
import { notify } from '../../utils_notify'
import { usePreferences } from '../../preferences/PreferencesProvider'
import { useTranslation } from '../../localization/useTranslation'

const NO_ANSWER = {
  completed: 'projects.answer.noWrittenAnswer',
  failed: 'projects.answer.stoppedWithoutAnswer',
  cancelled: 'projects.answer.cancelledWithoutAnswer',
}

// The chat's parser calls any Markdown with a code fence "code output"; here only real data gets the chat's cards.
function rendersAsMarkdown(content) {
  const type = detectCardType(content)
  if (type !== 'text' && type !== 'code_output') return false
  const trimmed = String(content || '').trim()
  return !trimmed.startsWith('{') && !trimmed.startsWith('[')
}

async function copyAnswer(content, t) {
  try {
    await navigator.clipboard.writeText(maskBrand(content))
    notify({ title: t('projects.answer.copied'), message: t('projects.answer.clipboard'), variant: 'success', ttl: 2500 })
  } catch (e) {
    notify({ title: t('projects.answer.copyFailed'), message: String(e?.message || e), variant: 'error', ttl: 6000 })
  }
}

export default function ProjectAnswer({ state, message, report, load, onRetry }) {
  const t = useTranslation()
  const { resolvedLocale } = usePreferences()
  if (!report && !message && load === 'loading') {
    return (
      <Panel>
        <LoadingState label={t('projects.outcome.loadingAnswer')} />
      </Panel>
    )
  }
  if (!report && !message && load === 'failed') {
    return (
      <Panel>
        <EmptyState
          icon={FileText}
          title={t('projects.answer.couldNotLoad')}
          description={t('projects.answer.couldNotRead')}
          action={<Button variant="secondary" onClick={onRetry}>{t('common.retry')}</Button>}
        />
      </Panel>
    )
  }
  if (!report && !message) {
    return (
      <Panel>
        <EmptyState icon={FileText} title={t('projects.answer.noAnswer')} description={t(NO_ANSWER[state] || 'projects.outcome.answerWhenFinished')} />
      </Panel>
    )
  }
  const content = report ? report.content : message.content
  const written = formatProjectTime(report ? report.updated_at : message.created_at, { locale: resolvedLocale })
  const description = [report && t('projects.answer.from', { path: maskBrand(report.path) }), written && t('projects.answer.written', { time: written })].filter(Boolean).join(' · ')
  return (
    <Panel
      title={t('projects.answer.final')}
      description={description || undefined}
      actions={
        <Button variant="secondary" size="sm" onClick={() => copyAnswer(content, t)}>
          <Copy aria-hidden="true" />
          {t('projects.answer.copy')}
        </Button>
      }
    >
      {report || rendersAsMarkdown(content) ? <Markdown>{content}</Markdown> : <AssistantMessageContent message={message} />}
    </Panel>
  )
}
