import {Fragment, useState} from 'react'
import {Button} from '../../ui'
import {truncatePreviewText} from '../cards/previewUtils'
import AttachmentDownload from '../review/AttachmentDownload'
import {isObject, isValueRef} from './researchStage.js'

export const textOf = value => (typeof value === 'string' && value.trim() ? value : null)
export const objectsOf = value => (Array.isArray(value) ? value.filter(isObject) : [])
export const textsOf = value => (Array.isArray(value) ? value.filter(textOf) : textOf(value) ? [value] : [])
export const countOf = value => (Number.isInteger(value) && value >= 0 ? String(value) : 'не указано')
export const lengthOf = value => (Array.isArray(value) ? value.length : 0)

export const MALFORMED = 'в нераспознанном формате'
export const malformed = value => value != null && typeof value !== 'string'
export const plainText = (value, missing) => (malformed(value) ? MALFORMED : textOf(value) || missing)

export const LIST = 'divide-y divide-hairline'
export const DISCLOSURE = 'cursor-pointer text-info hover:text-info/80'

export function Section({title, children}) {
  return <section className="space-y-2 border-t border-hairline pt-3">
    <h4 className="text-xs font-semibold uppercase tracking-wide text-ash">{title}</h4>
    <div className="space-y-2 text-sm text-graphite">{children}</div>
  </section>
}

// Per-item lists (books, batches, query rows) stay behind one summary line so a
// card reads as a digest first; the count tells whether opening it is worth it.
export function Collapsed({summary, count, children}) {
  return <details className="text-sm">
    <summary className={DISCLOSURE}>{Number.isInteger(count) ? `${summary} (${count})` : summary}</summary>
    <div className="mt-2 space-y-2">{children}</div>
  </details>
}

export function Subsection({title, children}) {
  return <div className="space-y-2">
    <h5 className="text-xs font-medium text-ash">{title}</h5>
    {children}
  </div>
}

export function StageSections({result, basis, limits}) {
  return <>
    <Section title="Что получено">{result}</Section>
    <Section title="Основание и доказательства">{basis}</Section>
    <Section title="Ограничения и нерешённые вопросы">{limits}</Section>
  </>
}

export function Muted({children}) {
  return <p className="text-ash">{children}</p>
}

export function Facts({rows}) {
  return <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_minmax(0,1fr)]">
    {rows.map(([label, value]) => <Fragment key={label}>
      <dt className="text-ash">{label}</dt>
      <dd className="mb-1 break-words text-ink sm:mb-0">{value}</dd>
    </Fragment>)}
  </dl>
}

export function JsonDisclosure({value, summary = 'Технические данные (JSON)'}) {
  const json = truncatePreviewText(JSON.stringify(value, null, 2))
  return <details className="text-xs">
    <summary className={DISCLOSURE}>{summary}</summary>
    <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-hairline bg-canvas p-3 text-graphite">{json.text}</pre>
    {json.isTruncated && <p className="mt-1 text-ash">Показаны первые 20 000 символов.</p>}
  </details>
}

export function ClampText({text, label, limit = 360, className = ''}) {
  const [open, setOpen] = useState(false)
  const characters = Array.from(text)
  const long = characters.length > limit
  return <div className={className}>
    <p className="whitespace-pre-wrap break-words">
      {label && <span className="text-ash">{label}: </span>}
      {long && !open ? `${characters.slice(0, limit).join('').trimEnd()}…` : text}
    </p>
    {long && <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}
      className="mt-1 rounded text-xs text-info underline underline-offset-2 hover:text-info/80">
      {open ? 'Свернуть' : 'Показать полностью'}
    </button>}
  </div>
}

// Scraped quotes often carry runs of empty lines from page layout; they add height, not meaning.
const compactLines = text => text.replace(/\n[^\S\n]*(\n[^\S\n]*){2,}/g, '\n\n')

export function Quote({text, caption}) {
  return <figure className="space-y-1">
    <blockquote className="border-l border-hairline pl-3 text-graphite"><ClampText text={compactLines(text)} limit={280}/></blockquote>
    {caption && <figcaption className="text-xs text-ash">{caption}</figcaption>}
  </figure>
}

export const UNAVAILABLE = 'значение недоступно'

export function Unavailable({label}) {
  return <span className="text-ash">{label ? `${label}: ${UNAVAILABLE}` : UNAVAILABLE}</span>
}

export function TextList({items, empty}) {
  if (isValueRef(items)) return <Muted>{UNAVAILABLE}</Muted>
  const texts = textsOf(items)
  if (!texts.length) return empty ? <Muted>{empty}</Muted> : null
  return <ul className="list-disc space-y-1 pl-5 marker:text-ash">
    {texts.map((text, index) => <li key={index}><ClampText text={text}/></li>)}
  </ul>
}

export function ItemLimitations({items}) {
  if (!textsOf(items).length && !isValueRef(items)) return null
  return <div className="space-y-1 text-xs text-ash">
    <p>Ограничения записи</p>
    <TextList items={items}/>
  </div>
}

export function Limitations({items}) {
  return <TextList items={items} empty="Ограничения не записаны"/>
}

export const shortText = text => (text.length > 12 ? `${text.slice(0, 12)}…` : text)

export function ShortHash({value}) {
  if (isValueRef(value)) return <Unavailable/>
  const hash = textOf(value)
  if (!hash) return <span className="text-ash">не указан</span>
  return <code className="break-all text-xs text-graphite" title={hash}>{shortText(hash)}</code>
}

export function ResearchDownload({projectId, file, label}) {
  if (isValueRef(file?.attachment_id)) return <Unavailable label={label}/>
  const attachmentId = textOf(file?.attachment_id)
  if (!attachmentId) return null
  if (!projectId) return <span className="inline-flex flex-wrap items-center gap-2">
    <Button variant="secondary" size="sm" disabled>{label}</Button>
    <span className="text-xs text-ash">Скачивание недоступно: проект сообщения не определён</span>
  </span>
  return <AttachmentDownload projectId={projectId} label={label} size="sm"
    reference={{attachment_id: attachmentId, filename: textOf(file.filename) || attachmentId}}/>
}
