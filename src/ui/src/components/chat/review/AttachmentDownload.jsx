import {useState} from 'react'
import {Button} from '../../ui'
import {downloadAttachment} from './downloadAttachment.js'

export default function AttachmentDownload({projectId, reference, label = 'Скачать файл', size = 'md'}) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function download() {
    setBusy(true); setError('')
    try { await downloadAttachment({projectId, reference}) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  if (!reference?.attachment_id) return null
  return <span className="inline-flex flex-wrap items-center gap-2">
    <Button variant="secondary" size={size} disabled={busy} onClick={download}>{busy ? 'Загрузка…' : label}</Button>
    {error && <span className="text-xs text-danger" role="alert">{error}</span>}
  </span>
}
