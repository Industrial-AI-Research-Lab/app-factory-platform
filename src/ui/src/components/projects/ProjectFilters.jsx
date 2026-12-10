import { useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { PROJECT_STATES } from '../../utils/projectListQuery'
import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'

const STATE_LABELS = {
  unfinished: 'projectsUi.projects.stateUnfinished',
  finished: 'projectsUi.projects.stateFinished',
  all: 'projectsUi.projects.stateAll',
}
const SEARCH_DEBOUNCE_MS = 300
const FIELD_CLASS =
  'bg-canvas border border-control-line rounded-lg text-sm text-ink'

export default function ProjectFilters({ filters, onChange, workflowOptions, counts }) {
  const t = useTranslation()
  const { formatNumber } = useLocaleFormat()
  const [query, setQuery] = useState(filters.q)
  const filtersRef = useRef(filters)
  filtersRef.current = filters

  useEffect(() => {
    setQuery(filters.q)
  }, [filters.q])

  useEffect(() => {
    if (query === filters.q) return undefined
    const timer = setTimeout(() => onChange({ ...filtersRef.current, q: query }), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query, filters.q, onChange])

  const listedWorkflow =
    !filters.workflow || workflowOptions.some((option) => option.id === filters.workflow)

  return (
    <div className="flex flex-wrap items-center gap-2.5 mb-4">
      <div className="relative flex-1 min-w-[220px]">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ash pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('projectsUi.projects.searchPlaceholder')}
          aria-label={t('projectsUi.projects.search')}
          autoComplete="off"
          spellCheck={false}
          className={`w-full placeholder:text-ash pl-9 pr-9 py-2 ${FIELD_CLASS}`}
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={t('projectsUi.eventFilterBar.clearSearch')}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 inline-flex items-center justify-center rounded bg-paper border border-hairline text-graphite hover:bg-mist-soft"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      <select
        value={filters.workflow}
        onChange={(e) => onChange({ ...filters, workflow: e.target.value })}
        aria-label={t('projects.workflow')}
        className={`max-w-[20rem] px-3 py-2 ${FIELD_CLASS}`}
      >
        <option value="">{t('projectsUi.projects.workflowAll')}</option>
        {!listedWorkflow && (
          <option value={filters.workflow}>{t('projectsUi.projects.workflowUnlisted', { id: filters.workflow.slice(0, 8) })}</option>
        )}
        {workflowOptions.map((option) => (
          <option key={option.id} value={option.id}>{option.label}</option>
        ))}
      </select>

      <div className="inline-flex bg-canvas border border-hairline rounded-lg p-1" role="group" aria-label={t('projectsUi.projects.runState')}>
        {PROJECT_STATES.map((state) => {
          const active = filters.state === state
          return (
            <button
              key={state}
              type="button"
              aria-pressed={active}
              onClick={() => onChange({ ...filters, state })}
              className={`inline-flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
                active ? 'bg-paper border border-hairline text-ink shadow' : 'text-ash hover:text-ink'
              }`}
            >
              {t(STATE_LABELS[state])}
              {counts && (
                <span className={`text-xs tabular-nums ${active ? 'text-graphite' : 'text-ash'}`}>
                  {formatNumber(counts[state])}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
