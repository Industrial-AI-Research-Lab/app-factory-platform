import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowUp, ChevronLeft, ChevronRight, MessageCircle, Users } from 'lucide-react'
import { Button, LoadingState, Markdown, Sheet, Textarea } from './ui'
import { useTranslation } from '../localization/useTranslation'
import { useLocaleFormat } from '../localization/useLocaleFormat'
import { maskBrand } from '../utils/brand'
import { useAssistantThread } from '../hooks/useAssistantThread'

function when(value, language) {
  const time = new Date(value)
  if (!Number.isFinite(time.getTime())) return ''
  return new Intl.DateTimeFormat(language || undefined, {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  }).format(time)
}

function HistoryEnd({ page, latest }) {
  const end = useRef(null)
  const scroller = useRef(null)
  const follow = useRef(true)
  useLayoutEffect(() => {
    let container = end.current?.parentElement
    while (container && !/auto|scroll/.test(getComputedStyle(container).overflowY)) {
      container = container.parentElement
    }
    if (!container) return undefined
    scroller.current = container
    if (!latest) container.scrollTop = 0
    const onScroll = () => { follow.current = container.scrollHeight - container.clientHeight - container.scrollTop < 100 }
    container.addEventListener('scroll', onScroll, { passive: true })
    return () => container.removeEventListener('scroll', onScroll)
  }, [latest])
  useLayoutEffect(() => {
    if (page && latest && follow.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight
  }, [latest, page])
  return <div ref={end} />
}

export default function ProjectAssistantPanel({ projectId, projectTitle, runId }) {
  const t = useTranslation()
  const [open, setOpen] = useState(false)
  const [params, setParams] = useSearchParams()
  const linkedRun = params.get('assistant_run')
  const visible = Boolean(linkedRun) || open
  const close = () => {
    setOpen(false)
    if (linkedRun) {
      const next = new URLSearchParams(params)
      next.delete('assistant_run')
      setParams(next, { replace: true })
    }
  }
  return <>
    <Button variant="secondary" aria-haspopup="dialog" aria-expanded={visible} onClick={() => setOpen(true)}>
      <MessageCircle aria-hidden="true" />{t('projectAssistant.name')}
    </Button>
    <RunAssistantSheet key={linkedRun || runId} projectId={projectId} projectTitle={projectTitle}
      runId={linkedRun || runId} open={visible} onClose={close} />
  </>
}

function RunAssistantSheet({ projectId, projectTitle, runId, open, onClose }) {
  const t = useTranslation()
  const { locale } = useLocaleFormat()
  const thread = useAssistantThread(projectId, runId, open)
  const inputId = useId()
  const { page, before, setBefore } = thread

  const fillExample = (key) => { thread.setDraft(t(key)); document.getElementById(inputId)?.focus() }
  const ask = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void thread.send()
    }
  }
  const footer = (
    <div className="w-full space-y-3">
      {thread.sendError && <p role="alert" className="text-sm text-danger">{t({ model: 'projectAssistant.modelError', evidence: 'projectAssistant.evidenceError', retry: 'projectAssistant.retryError', send: 'projectAssistant.sendError' }[thread.sendError])}</p>}
      <Textarea id={inputId} aria-label={t('projectAssistant.question')} placeholder={t('projectAssistant.question')}
        maxLength={4000} disabled={thread.sending || !runId} value={thread.draft}
        onChange={event => thread.setDraft(event.target.value)} onKeyDown={ask} rows={2}
        className="min-h-0 resize-none" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 text-xs text-ash"><Users size={15} aria-hidden="true" />{t('projectAssistant.shared')}</span>
        <Button type="submit" disabled={!runId || !thread.draft.trim() || thread.sending}>
          <ArrowUp aria-hidden="true" />{t(thread.sending ? 'projectAssistant.sending' : 'projectAssistant.send')}
        </Button>
      </div>
    </div>
  )

  return (
      <Sheet open={open} onClose={onClose} title={t('projectAssistant.name')}
        description={<><span>{maskBrand(projectTitle || projectId)}</span>{runId && <span title={runId}> · {t('projectAssistant.run')} <span className="font-mono">{runId.slice(0, 8)}</span></span>}</>}
        onSubmit={thread.send} actions={footer}>
        {!runId ? <p className="text-sm text-ash">{t('projectAssistant.noRun')}</p> : <>
          {thread.readError && <div role="alert" className="mb-4 flex flex-wrap items-center gap-2 text-sm text-danger">
            {t('projectAssistant.readError')}<Button size="sm" variant="secondary" onClick={thread.refresh}>{t('projectAssistant.retry')}</Button>
          </div>}
          {!page && !thread.readError && <LoadingState label={t('projectAssistant.loading')} />}
          {page && (page.earlier || before !== null) && <nav aria-label={t('projectAssistant.history')} className="mb-5 flex flex-wrap justify-between gap-2">
            {page.earlier && <Button size="sm" variant="ghost" onClick={() => setBefore(page.turns[0].sequence)}><ChevronLeft aria-hidden="true" />{t('projectAssistant.earlier')}</Button>}
            {before !== null && <Button size="sm" variant="ghost" onClick={() => setBefore(null)}>{t('projectAssistant.latest')}<ChevronRight aria-hidden="true" /></Button>}
          </nav>}
          {page && !page.turns.length && <div className="space-y-4">
            <h3 className="text-base font-medium text-ink">{t('projectAssistant.empty')}</h3>
            <div className="flex flex-wrap gap-2">
              {['projectAssistant.exampleState', 'projectAssistant.exampleErrors'].map(key => (
                <Button key={key} variant="secondary" onClick={() => fillExample(key)}>{t(key)}</Button>
              ))}
            </div>
          </div>}
          <section aria-label={t('projectAssistant.history')} className="space-y-7">
            {page?.turns.map(turn => <article key={turn.id} className="min-w-0 space-y-3">
              <div className="ml-8 rounded-lg bg-mist-soft px-4 py-3">
                <div className="mb-1 flex flex-wrap items-baseline gap-x-2 text-xs text-ash">
                  <span className="font-semibold text-graphite">{t(turn.mine ? 'projectAssistant.you' : 'projectAssistant.member')}</span>
                  <time dateTime={turn.created_at}>{when(turn.created_at, locale)}</time>
                </div>
                <p className="whitespace-pre-wrap break-words text-sm leading-6 text-ink">{maskBrand(turn.question)}</p>
              </div>
              <div className="max-w-prose">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-graphite"><MessageCircle size={15} aria-hidden="true" />{t('projectAssistant.name')}</div>
                {turn.answer === null ? <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm text-ash">{t('projectAssistant.pending')}</p>
                  {!thread.sending && <Button size="sm" variant="secondary" onClick={() => thread.retryAnswer(turn.id)}>{t('projectAssistant.requestAnswer')}</Button>}
                </div>
                  : <Markdown className="break-words text-sm leading-6 text-ink">{turn.answer}</Markdown>}
              </div>
            </article>)}
          </section>
          <HistoryEnd key={before ?? 'latest'} page={page} latest={before === null} />
        </>}
      </Sheet>
  )
}
