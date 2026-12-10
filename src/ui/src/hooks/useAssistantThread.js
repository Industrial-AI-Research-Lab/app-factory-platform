import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch } from '../utils_api'

export const ASSISTANT_HISTORY_EVENT = 'project_assistant_message'

export function useAssistantThread(projectId, runId, open) {
  const [before, setBefore] = useState(null)
  const [page, setPage] = useState(null)
  const [readError, setReadError] = useState(false)
  const [sendError, setSendError] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [revision, setRevision] = useState(0)
  const alive = useRef(true)
  const pending = useRef(false)
  const attempt = useRef(null)
  const base = `/projects/${encodeURIComponent(projectId)}/messages`
  const refresh = useCallback(() => setRevision(n => n + 1), [])

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    if (!open || !runId) return undefined
    const controller = new AbortController()
    const params = new URLSearchParams({ run_id: runId })
    if (before !== null) params.set('before', before)
    let timer
    let reading = false
    const load = async () => {
      if (reading || controller.signal.aborted) return
      clearTimeout(timer)
      reading = true
      try {
        const response = await apiFetch(`${base}/assistant-history?${params}`, { signal: controller.signal })
        if (!response.ok) throw new Error('history')
        const data = await response.json()
        if (controller.signal.aborted) return
        if (data.run_id !== runId || !Array.isArray(data.turns)) throw new Error('scope')
        if (before !== null && !data.turns.length) { setBefore(null); return }
        setPage({ before, turns: data.turns, earlier: data.has_earlier })
        setReadError(false)
      } catch {
        if (!controller.signal.aborted) setReadError(true)
      } finally {
        reading = false
        if (!controller.signal.aborted && !document.hidden) timer = setTimeout(load, 5000)
      }
    }
    const onVisible = () => { if (!document.hidden) void load() }
    const onAssistantMessage = event => {
      if (event.detail?.project_id === projectId && event.detail?.run_id === runId) refresh()
    }
    void load()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    window.addEventListener(ASSISTANT_HISTORY_EVENT, onAssistantMessage)
    return () => {
      controller.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      window.removeEventListener(ASSISTANT_HISTORY_EVENT, onAssistantMessage)
    }
  }, [base, before, open, projectId, refresh, revision, runId])

  const submit = async (questionId) => {
    const content = draft.trim()
    if (!runId || (!questionId && !content) || pending.current) return
    pending.current = true
    setSending(true)
    setSendError(false)
    try {
      let response
      if (questionId) {
        response = await apiFetch(`${base}/assistant-history/${encodeURIComponent(questionId)}/answer?${new URLSearchParams({ run_id: runId })}`, { method: 'POST' })
      } else {
        if (attempt.current?.content !== content) {
          const bytes = crypto.getRandomValues(new Uint8Array(16))
          const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
          attempt.current = { content, id }
        }
        const params = new URLSearchParams({ recipient: 'metaagent', run_id: runId, request_id: attempt.current.id })
        response = await apiFetch(`${base}?${params}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content }),
        })
      }
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        if (body?.detail?.code === 'assistant_model_unavailable') {
          if (alive.current) setSendError('model')
          return
        }
        if (body?.detail?.code === 'assistant_evidence_unavailable') {
          if (alive.current) setSendError('evidence')
          return
        }
        throw new Error('send')
      }
      if (alive.current && !questionId) {
        setDraft('')
        attempt.current = null
        setBefore(null)
      }
    } catch {
      if (alive.current) setSendError(questionId ? 'retry' : 'send')
    } finally {
      pending.current = false
      if (alive.current) { setSending(false); refresh() }
    }
  }

  return { page: page?.before === before ? page : null, before, setBefore, draft, setDraft,
    sending, sendError, readError, send: () => submit(null), retryAnswer: submit, refresh }
}
