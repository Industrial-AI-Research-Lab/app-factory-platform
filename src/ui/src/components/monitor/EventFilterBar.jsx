import { useTranslation } from '../../localization/useTranslation'
import { useEffect, useRef } from 'react'
import { Search, X, Activity, List } from 'lucide-react'
import EventFacetDropdown from './EventFacetDropdown'
import { facetValueLabel } from '../../utils/eventFacets'

function SegButton({ active, onClick, icon: Icon, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-md transition-colors ${
        active ? 'bg-paper border border-hairline text-ink shadow' : 'text-ash hover:text-ink'
      }`}
    >
      <Icon className="w-3.5 h-3.5" />
      {children}
    </button>
  )
}

function Chip({ label, value, onRemove }) {
  const t = useTranslation()
  return (
    <span className="inline-flex items-center gap-1.5 text-xs bg-mist border border-hairline text-ink rounded-full pl-2.5 pr-1 py-1">
      {label && <span className="text-ash">{label}</span>}
      <span className="font-mono">{value}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={t('projectsUi.eventFilterBar.remove', { label, value })}
        className="w-4 h-4 inline-flex items-center justify-center rounded-full hover:bg-paper"
      >
        <X className="w-3 h-3" />
      </button>
    </span>
  )
}

/**
 * The Events tab toolbar: free-text/token search, one dropdown per facet, the
 * Signal/Raw view toggle with a "telemetry hidden" note, and removable chips
 * for the active query + facet selections. Pure presentation — all state lives
 * in EventsTab; `counts`/`teleHidden`/`shown`/`total` come from the facet view.
 */
export default function EventFilterBar({
  level, onLevelChange,
  query, onQueryChange,
  facets, counts, selected,
  onToggle, onClearFacet, onClearAll,
  teleHidden, shown, total,
}) {
  const t = useTranslation()
  const inputRef = useRef(null)

  useEffect(() => {
    const onKey = (e) => {
      const el = document.activeElement
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
      if (e.key === '/' && !typing) {
        e.preventDefault()
        inputRef.current?.focus()
      } else if (e.key === 'Escape' && el === inputRef.current) {
        if (query) onQueryChange('')
        else inputRef.current?.blur()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [query, onQueryChange])

  const hasActive = Boolean(query.trim()) || facets.some((f) => (selected[f.key]?.size || 0) > 0)

  return (
    <div className="flex flex-col gap-3 mb-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ash pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={t('projectsUi.eventFilterBar.searchAgentsToolsResultsOrAgentToolStatus')}
            autoComplete="off"
            spellCheck={false}
            aria-label={t('projectsUi.eventFilterBar.searchEvents')}
            className="w-full bg-paper border border-control-line rounded-lg text-sm text-ink placeholder:text-ash pl-9 pr-9 py-2"
          />
          {query ? (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label={t('projectsUi.eventFilterBar.clearSearch')}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 inline-flex items-center justify-center rounded bg-paper border border-hairline text-graphite hover:bg-mist-soft"
            >
              <X className="w-3 h-3" />
            </button>
          ) : (
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-ash border border-hairline rounded px-1.5 py-px">
              /
            </span>
          )}
        </div>
        {facets.map((f) => (
          <EventFacetDropdown
            key={f.key}
            facet={f}
            counts={counts[f.key] || new Map()}
            selected={selected[f.key] || new Set()}
            onToggle={(v) => onToggle(f.key, v)}
            onClear={() => onClearFacet(f.key)}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex bg-canvas border border-hairline rounded-lg p-1" role="group" aria-label={t('projectsUi.eventFilterBar.viewLevel')}>
          <SegButton active={level === 'signal'} onClick={() => onLevelChange('signal')} icon={Activity}>{t('projectsUi.eventFilterBar.signal')}</SegButton>
          <SegButton active={level === 'raw'} onClick={() => onLevelChange('raw')} icon={List}>{t('projectsUi.eventFilterBar.raw')}</SegButton>
        </div>
        <span className="font-mono text-xs text-ash whitespace-nowrap">
          {t('projectsUi.eventFilterBar.showing', { shown, total })}
        </span>
        <div className="flex-1" />
        {teleHidden > 0 && (
          <span className="inline-flex items-center gap-2 text-xs text-ash">
            <span className="w-1.5 h-1.5 rounded-full bg-warning" />
            {t('projectsUi.eventFilterBar.telemetryHidden', { count: teleHidden })}
            <button type="button" onClick={() => onLevelChange('raw')} className="text-info font-medium hover:underline">
              {t('projectsUi.eventFilterBar.showAll')}
            </button>
          </span>
        )}
      </div>

      {hasActive && (
        <div className="flex flex-wrap items-center gap-2">
          {query.trim() && (
            <Chip label={t('projectsUi.eventFilterBar.search')} value={`“${query.trim()}”`} onRemove={() => onQueryChange('')} />
          )}
          {facets.flatMap((f) =>
            [...(selected[f.key] || [])].map((v) => (
              <Chip
                key={`${f.key}:${v}`}
                label={f.key === 'status' ? t('projectsUi.eventFilterBar.status') : f.label}
                value={facetValueLabel(f, v)}
                onRemove={() => onToggle(f.key, v)}
              />
            )),
          )}
          <button
            type="button"
            onClick={onClearAll}
            className="text-xs text-ash hover:text-danger/80 underline underline-offset-2"
          >
            {t('projectsUi.eventFilterBar.clearAll')}
          </button>
        </div>
      )}
    </div>
  )
}
