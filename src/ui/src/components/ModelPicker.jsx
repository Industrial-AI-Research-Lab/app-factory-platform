import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import { useModels } from '../hooks/useModels'
import { useModelAvailability } from '../hooks/useModelAvailability'
import { maskBrand } from '../utils/brand'
import { ModelPickerResults } from './ModelPickerResults'
export { ModelPickerResults } from './ModelPickerResults'
import InlineModelPicker from './InlineModelPicker'
import { useTranslation } from '../localization/useTranslation.js'

export default function ModelPicker({ inline = false, ...props }) {
  return inline ? <InlineModelPicker {...props} /> : <DropdownModelPicker {...props} />
}

function DropdownModelPicker({ value, onChange, tenantId }) {
  const t = useTranslation()
  const unavailable = useModelAvailability(value, tenantId)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const containerRef = useRef(null)
  const sentinelRef = useRef(null)

  const { models, loading, loadingMore, hasMore, fetchMore, error, reset } = useModels({
    q: search,
    limit: 50,
    enabled: open,
    tenantId,
  })

  useEffect(() => {
    if (!sentinelRef.current) return
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) fetchMore() },
      { threshold: 0.1 }
    )
    observer.observe(sentinelRef.current)
    return () => observer.disconnect()
  }, [fetchMore])

  useEffect(() => {
    if (!open) { setSearch(''); return }
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between bg-paper border border-control-line rounded px-2 py-1.5 text-sm text-left hover:bg-mist-soft"
      >
        <span className="truncate text-ink">{maskBrand(value) || t('models.select')}{unavailable && ` · ${t('models.unavailable')}`}</span>
        <ChevronDown className={`w-3.5 h-3.5 ml-1 flex-shrink-0 text-ash transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-[280px] bg-paper border border-hairline rounded-lg shadow-xl">
          <div className="relative border-b border-hairline">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ash" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('models.searchPlaceholder')}
              aria-label={t('models.search')}
              className="w-full bg-transparent pl-8 pr-3 py-2 text-sm text-ink focus-visible:outline-offset-[-2px]"
              autoFocus
            />
          </div>

          <button
            type="button"
            onClick={() => { onChange(''); setOpen(false) }}
            className={`w-full text-left px-3 py-2 text-sm border-b border-hairline hover:bg-mist-soft ${!value ? 'text-info' : 'text-ash'}`}
          >
            {t('models.select')}
          </button>

          <div className="max-h-56 overflow-y-auto">
            <ModelPickerResults
              models={models} loading={loading} value={value} error={error} reset={reset}
              hasMore={hasMore} loadingMore={loadingMore} sentinelRef={sentinelRef}
              onChange={(id) => { onChange(id); setOpen(false); setSearch('') }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
