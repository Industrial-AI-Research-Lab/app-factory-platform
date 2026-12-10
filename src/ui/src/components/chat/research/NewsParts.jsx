import {createContext, useContext} from 'react'
import {isObject} from './researchStage.js'
import {
  ADOPTION_STAGES, COMPANY_ROLES, DATE_ASSESSMENTS, EVIDENCE_LEVELS, PUBLICATION_DECISIONS, labelOf,
} from './researchLabels.js'
import {Badge} from '../../ui'
import {ClampText, Facts, ItemLimitations, LIST, Muted, Quote, ShortHash, objectsOf, textOf, textsOf} from './researchParts'

const DECISION_TONES = {include: 'success', uncertain: 'warning'}

function companiesText(companies) {
  const named = objectsOf(companies).filter(company => textOf(company.name))
  if (!named.length) return 'не указано'
  return named.map(company => (textOf(company.role)
    ? `${company.name} (${labelOf(COMPANY_ROLES, company.role)})` : company.name)).join(', ')
}

const quotesOf = value => objectsOf(value).filter(item => textOf(item.quote))

export const NewsSources = createContext(new Map())

export const newsSourcesOf = snapshot => new Map(objectsOf(snapshot?.sources)
  .filter(source => textOf(source.source_id)).map(source => [source.source_id, source]))

function webUrl(value) {
  if (!textOf(value)) return null
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

export function SourceLink({sourceId}) {
  const source = useContext(NewsSources).get(sourceId)
  const url = webUrl(source?.url), title = textOf(source?.title)
  if (!url) return title ? <span className="break-words text-ink">{title}</span> : <ShortHash value={sourceId}/>
  const domain = url.hostname.replace(/^www\./, '')
  return <a href={url.href} target="_blank" rel="noopener noreferrer"
    className="break-words text-info underline underline-offset-2 hover:text-info/80">{title ? `${title} · ${domain}` : domain}</a>
}

const sourceCaption = sourceId => <>Источник <SourceLink sourceId={sourceId}/></>

export function NewsEvent({event}) {
  const adoption = isObject(event.adoption) ? event.adoption : null
  return <li className="space-y-2 py-3">
    <ClampText className="font-medium text-ink" text={textOf(event.description) || 'Описание события не записано'}/>
    <Facts rows={[
      ['Технология', textOf(event.technology) || 'не указана'],
      ['Задача', textOf(event.task) || 'не указана'],
      ['Объект', textOf(event.object) || 'не указан'],
      ['Дата события', textOf(event.time) || 'не указана'],
      ['Уровень доказательности', labelOf(EVIDENCE_LEVELS, event.evidence_level, 'не указан')],
      ['Компании', companiesText(event.companies)],
      ['Внедрение', adoption ? labelOf(ADOPTION_STAGES, adoption.stage) : 'не указано'],
      ['Источников', Array.isArray(event.source_ids) ? String(event.source_ids.length) : 'не указано'],
    ]}/>
    {quotesOf(event.evidence).map((item, index) => <Quote key={index} text={item.quote} caption={sourceCaption(item.source_id)}/>)}
    {adoption && textOf(adoption.quote) && <Quote text={adoption.quote} caption="Подтверждение стадии внедрения"/>}
    {textOf(event.merge_reason) && <ClampText label="Основание объединения" text={event.merge_reason}/>}
    <ItemLimitations items={event.limitations}/>
  </li>
}

export function EventList({events}) {
  const items = objectsOf(events)
  if (!items.length) return <Muted>Событий нет</Muted>
  return <ul className={LIST}>{items.map((event, index) => <NewsEvent key={index} event={event}/>)}</ul>
}

export function decisionSummary(publications) {
  const counts = {include: 0, exclude: 0, uncertain: 0, other: 0}
  for (const publication of publications)
    counts[Object.hasOwn(PUBLICATION_DECISIONS, publication.decision) ? publication.decision : 'other'] += 1
  const known = Object.entries(PUBLICATION_DECISIONS).map(([key, label]) => `${label}: ${counts[key]}`)
  return [...known, ...(counts.other ? [`Другое: ${counts.other}`] : [])].join(' · ')
}

function Publication({publication}) {
  const categories = textsOf(publication.categories)
  return <li className="space-y-2 py-3">
    <div className="flex flex-wrap items-center gap-2">
      <Badge tone={DECISION_TONES[publication.decision]}>{labelOf(PUBLICATION_DECISIONS, publication.decision, 'Решение не указано')}</Badge>
      <span className="text-xs text-ash">{sourceCaption(publication.source_id)}</span>
    </div>
    {textOf(publication.reason) ? <ClampText label="Причина" text={publication.reason}/> : <Muted>Причина не записана</Muted>}
    {categories.length > 0 && <p className="text-xs text-ash">Категории: {categories.join(', ')}</p>}
    {quotesOf(publication.evidence).map((item, index) => <Quote key={index} text={item.quote}/>)}
    <ItemLimitations items={publication.limitations}/>
  </li>
}

export function PublicationList({publications}) {
  if (!publications.length) return <Muted>Публикаций в снимке источников нет</Muted>
  return <ul className={LIST}>{publications.map((publication, index) => <Publication key={index} publication={publication}/>)}</ul>
}

export function DateAssessments({items}) {
  const assessments = objectsOf(items)
  if (!assessments.length) return <Muted>Оценок дат нет</Muted>
  return <ul className="space-y-1">{assessments.map((item, index) => <li key={index} className="break-words">
    {sourceCaption(item.source_id)}: {labelOf(DATE_ASSESSMENTS, item.assessment, 'оценка не указана')}
    {textOf(item.reason) && ` — ${item.reason}`}
  </li>)}</ul>
}
