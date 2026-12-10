import {useRef, useState} from 'react'
import {blocksCard, submitReviewDecision} from './reviewActions.js'

const NOTICES = {
  refine: 'Комментарий отправлен. Карточка обновится, когда будет готова новая версия.',
  decided: 'Решение сохранено.',
}

export default function useReviewAction({projectId, message, refetchMessages}) {
  const lock = useRef(false)
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState(''), [blocked, setBlocked] = useState(false)
  const [editing, setEditing] = useState(false), [feedback, setFeedback] = useState('')
  async function refresh() {
    setBlocked(false); setNotice('')
    await refetchMessages?.()
  }
  async function submit(action, text = feedback.trim(), selection) {
    if (lock.current || blocked) return
    lock.current = true; setBusy(true); setNotice('')
    try {
      await submitReviewDecision({projectId, runId: message.run_id, data: message.data, action, feedback: text, selection})
      setBlocked(true); setEditing(false)
      setNotice(action === 'refine' ? NOTICES.refine : NOTICES.decided)
    } catch (error) {
      setNotice(error.message)
      if (blocksCard(error)) setBlocked(true)
    } finally {
      lock.current = false; setBusy(false)
    }
  }
  return {busy, blocked, notice, editing, setEditing, feedback, setFeedback, submit, refresh}
}
