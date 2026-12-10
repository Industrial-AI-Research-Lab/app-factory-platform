import {Files} from 'lucide-react'
import ReviewCard from './review/ReviewCard'
import ReviewDecisions from './review/ReviewDecisions'
import useReviewAction from './review/useReviewAction'
import AttachmentDownload from './review/AttachmentDownload'
import {isPending} from './review/reviewStatus'
import {formatBytes} from './research/researchLabels.js'

const DECISIONS = ['approve', 'reject']

const fileId = file => (typeof file?.id === 'string' && file.id.trim() ? file.id : undefined)

export function validManifest(files) {
  return Array.isArray(files) && files.length > 0 && files.every(fileId) && new Set(files.map(fileId)).size === files.length
}

// The manifest the agent reads inlines each document's text; the list a person checks does not.
export function manifestListing(files) {
  if (!Array.isArray(files)) return files
  return files.map(file => (file && typeof file === 'object'
    ? Object.fromEntries(Object.entries(file).filter(([key]) => key !== 'text_content'))
    : file))
}

export default function ManifestReview({projectId, message, refetchMessages}) {
  const custom = message.data.context_snapshot?.custom || {}
  const files = custom.project_attachments
  const action = useReviewAction({projectId, message, refetchMessages})
  const valid = validManifest(files)
  return <ReviewCard icon={Files} title="Документы для исследования" message={message} decisions={DECISIONS}
    json={manifestListing(files)} jsonSummary="Список документов (JSON)"
    controls={isPending(message) && <ReviewDecisions action={action} data={message.data} decisions={DECISIONS}
      approveLabel="Утвердить документы" canApprove={valid}/>}>
    <p className="text-sm whitespace-pre-wrap">{typeof custom.user_prompt === 'string' ? custom.user_prompt : ''}</p>
    {!valid && <p className="text-sm text-danger" role="alert">Список документов пуст или содержит некорректные или повторяющиеся идентификаторы. Обновите состав документов.</p>}
    <div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr className="text-ash">
      <th className="py-2 font-medium">Документ</th><th className="font-medium">Размер</th><th className="font-medium">Формат</th><th className="font-medium">Действие</th></tr></thead>
      <tbody>{Array.isArray(files) && files.map((file, i) => {
        const id = fileId(file)
        return <tr key={i} className="border-t border-hairline">
          <td className="py-3 pr-4 max-w-xs break-words">{file?.filename || 'Без названия'}<code className="block text-xs text-ash break-all">{id}</code></td>
          <td className="pr-4 whitespace-nowrap">{Number.isInteger(file?.size_bytes) && file.size_bytes >= 0 ? formatBytes(file.size_bytes) : 'Не указан'}</td>
          <td className="pr-4">{file?.content_type || 'Не указан'}</td>
          <td className="py-2"><AttachmentDownload projectId={projectId} reference={{attachment_id: id, filename: file?.filename}} label="Открыть файл" size="sm"/></td>
        </tr>
      })}</tbody></table></div>
    <p className="text-xs text-ash">Состав обработки определяется утверждённым списком документов. Наличие контрольной суммы не означает, что файл уже проверен.</p>
  </ReviewCard>
}
