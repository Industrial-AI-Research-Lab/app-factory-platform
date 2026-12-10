import {useState} from 'react'
import {Button, Field, Textarea} from '../../ui'
import ConfirmDialog from '../../ConfirmDialog'
import {rejectEndsRun} from '../research/researchSteps.js'

export default function ReviewDecisions({
  action, data, decisions, approveLabel, rejectLabel = 'Отклонить', refineLabel = 'Что изменить',
  canApprove = true, canReject = true, onRefine,
}) {
  const [confirming, setConfirming] = useState(false)
  const locked = action.busy || action.blocked
  const text = action.feedback.trim()
  const reject = () => action.submit('reject', text)
  const refine = () => (onRefine ? onRefine(text) : action.submit('refine', text))
  const endsRun = rejectEndsRun(data?.next_steps)
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2">
      {decisions.includes('approve') && <Button disabled={locked || !canApprove} onClick={() => action.submit('approve', '')}>
        {action.busy ? 'Обработка…' : approveLabel}
      </Button>}
      {decisions.includes('revise') && <Button variant="secondary" disabled={locked || !canApprove} aria-expanded={action.editing}
        onClick={() => action.setEditing(true)}>Запросить изменения</Button>}
      {decisions.includes('reject') && <Button variant="secondary" disabled={locked || !canReject}
        onClick={endsRun ? () => setConfirming(true) : reject}>{rejectLabel}</Button>}
    </div>
    {action.editing && <div className="space-y-2">
      <Field label={refineLabel} required>
        <Textarea rows={3} value={action.feedback} disabled={locked || !canApprove} onChange={event => action.setFeedback(event.target.value)}/>
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={locked || !canApprove || !text} onClick={refine}>Отправить на доработку</Button>
        <Button variant="ghost" disabled={action.busy} onClick={() => action.setEditing(false)}>Отмена</Button>
      </div>
    </div>}
    {action.notice && <p role="status" className="text-sm text-warning">{action.notice}</p>}
    {action.blocked && <Button variant="secondary" onClick={action.refresh} disabled={action.busy}>Обновить карточку</Button>}
    <ConfirmDialog open={confirming} title={`${rejectLabel}?`} message="После этого решения выполнение завершится."
      confirmLabel={rejectLabel} cancelLabel="Отмена" variant="danger"
      onConfirm={() => { setConfirming(false); reject() }} onClose={() => setConfirming(false)}/>
  </div>
}
