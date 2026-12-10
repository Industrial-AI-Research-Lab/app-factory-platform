import { useState } from 'react'
import { useTranslation } from '../../localization/useTranslation'
import { apiRepairDetail, localizeApiError } from '../../localization/apiError'
import { apiFetch, readApiError } from '../../utils_api'
import { maskBrand } from '../../utils/brand'
import Button from '../ui/Button'
import Field, { Textarea } from '../ui/Field'

export default function RefineControls({ data, projectId, subtype, onRefined }) {
  const t = useTranslation()
  const [notice, setNotice] = useState('')
  const [feedback, setFeedback] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const submit = async () => {
    if (submitting || !feedback.trim()) return
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const query = new URLSearchParams({ approval_type: subtype })
      const response = await apiFetch(`/projects/${projectId}/refine?${query}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approval_id: data?.approval_id, expected_data: data, feedback: feedback.trim() }),
      })
      if (!response.ok) {
        const failure = await readApiError(response)
        setError(apiRepairDetail(failure, 404, 409) || localizeApiError(t, failure))
      } else {
        const result = await response.json()
        if (result.refined === false) setNotice(t('projectsUi.approval.feedbackOnly'))
        setFeedback('')
      }
    } catch { setError(t('projectsUi.approval.outcomeUnknown')) }
    finally {
      if (onRefined) await onRefined()
      setSubmitting(false)
    }
  }
  return <div className="mb-4 space-y-2">
    <Field label="Requested changes">
      <Textarea placeholder="Requested changes" value={feedback} onChange={e => setFeedback(e.target.value)} />
    </Field>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="text-sm text-danger break-words">{maskBrand(error)}</p>}
    <Button variant="secondary" onClick={submit} disabled={submitting || !feedback.trim()}>{submitting ? 'Submitting...' : 'Request changes'}</Button>
  </div>
}
