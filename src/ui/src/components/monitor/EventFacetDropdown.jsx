import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Check } from 'lucide-react'
import { facetValueLabel } from '../../utils/eventFacets'

const LONG_LIST = 7

/**
 * One facet's dropdown: a button that opens a checkbox list of the facet's
 * values with per-value counts. `counts` is the option->count Map for this
 * facet (already computed over the other active facets). Toggling a value calls
 * `onToggle`. Closes on outside click / Escape.
 */
export default function EventFacetDropdown({ facet, counts, selected, onToggle, onClear, defaultOpen = false }) {
  const t = useTranslation()
  const { formatNumber } = useLocaleFormat()
  const [open, setOpen] = useState(defaultOpen)
  const [filter, setFilter] = useState('')
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const options = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a))
  const facetLabel = t(`projectsUi.eventFacet.${facet.key}`, { defaultValue: facet.label })
  const labelFor = (v) => {
    const value = facetValueLabel(facet, v)
    return facet.key === 'status' || facet.key === 'category'
      ? t(`projectsUi.eventFacet.${facet.key}.${v}`, { defaultValue: value })
      : value
  }
  const shown = filter
    ? options.filter((o) => labelFor(o).toLowerCase().includes(filter.toLowerCase()))
    : options
  const nSel = selected.size

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="true"
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 text-sm rounded-lg px-3 py-2 border transition-colors ${
          nSel
            ? 'border-ink text-ink bg-mist'
            : 'border-hairline text-graphite bg-paper hover:bg-mist-soft'
        }`}
      >
        <span>{facetLabel}</span>
        {nSel > 0 && (
          <span className="text-xs min-w-[16px] text-center bg-info-soft text-info rounded-full px-1.5 py-px">
            {formatNumber(nSel)}
          </span>
        )}
        <ChevronDown className={`w-3.5 h-3.5 opacity-70 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute z-40 top-[calc(100%+6px)] left-0 min-w-[248px] max-w-[320px] bg-paper border border-hairline rounded-xl shadow-xl p-2">
          {options.length > LONG_LIST && (
            <input
              type="search"
              autoFocus
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={t('projectsUi.eventFacet.filter', { facet: facetLabel })}
              className="w-full bg-paper border border-control-line rounded-lg px-2.5 py-1.5 text-xs text-ink placeholder:text-ash mb-1.5"
            />
          )}
          <div className="max-h-64 overflow-auto flex flex-col gap-px">
            {shown.length === 0 ? (
              <div className="text-xs text-ash px-2 py-1.5">{t('projectsUi.eventFacetDropdown.noValues')}</div>
            ) : shown.map((v) => {
              const on = selected.has(v)
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() => onToggle(v)}
                  aria-checked={on}
                  role="menuitemcheckbox"
                  className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-left w-full hover:bg-mist-soft"
                >
                  <span className={`w-4 h-4 rounded flex items-center justify-center border flex-none ${
                    on ? 'bg-ink border-ink' : 'border-control-line'
                  }`}>
                    {on && <Check className="w-3 h-3 text-ink-fg" />}
                  </span>
                  <span className={`flex-1 text-sm text-ink truncate ${facet.mono ? 'font-mono text-xs' : ''}`}>
                    {labelFor(v)}
                  </span>
                  <span className="font-mono text-xs text-ash">{formatNumber(counts.get(v))}</span>
                </button>
              )
            })}
          </div>
          <div className="flex justify-between items-center pt-2 mt-1 border-t border-hairline px-1">
            <span className="text-xs text-ash font-mono">{t('projectsUi.eventFacet.values', { count: options.length })}</span>
            <button
              type="button"
              onClick={() => { onClear(); setFilter('') }}
              className="text-xs text-ash hover:text-info hover:underline"
            >
              {t('projectsUi.eventFacetDropdown.clear')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
