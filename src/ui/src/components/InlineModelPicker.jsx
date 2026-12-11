import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { Button, Field, Input, SearchInput, Select } from './ui'
import { useModels } from '../hooks/useModels'
import { useModelAvailability } from '../hooks/useModelAvailability'
import { maskBrand } from '../utils/brand'
import { useTranslation } from '../localization/useTranslation.js'
import { ModelPickerResults } from './ModelPickerResults'
import { filterPreviewModels, modelReasoning } from './inlineModelCatalog'

const PAGE_SIZE = 50
const EMPTY_FILTERS = { provider: '', reasoning: '', free: '', maxOutputPrice: '', sortBy: '', sortDir: 'asc' }

export default function InlineModelPicker({ value, onChange, onSelectModel, tenantId, previewModels }) {
  const t = useTranslation()
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [page, setPage] = useState({ key: '', count: PAGE_SIZE, source: previewModels })
  const [selection, setSelection] = useState(null)
  const sentinel = useRef(null)
  const filterId = useId()
  const preview = Array.isArray(previewModels)
  const unavailable = useModelAvailability(value, tenantId, !preview)
  const query = useMemo(() => ({
    q: search,
    provider: filters.provider || undefined,
    reasoning: filters.reasoning === '' ? undefined : filters.reasoning === 'true',
    free: filters.free === '' ? undefined : filters.free === 'true',
    maxOutputPrice: filters.maxOutputPrice === '' ? undefined : Number(filters.maxOutputPrice),
    sortBy: filters.sortBy || undefined,
    sortDir: filters.sortDir,
  }), [search, filters])
  const catalog = useModels({ ...query, tenantId, enabled: !preview })
  const filtered = useMemo(() => preview ? filterPreviewModels(previewModels, query) : [], [preview, previewModels, query])
  const pageKey = JSON.stringify(query)
  useEffect(() => {
    setPage({ key: pageKey, count: PAGE_SIZE, source: previewModels })
  }, [pageKey, previewModels])
  const visibleCount = page.key === pageKey && page.source === previewModels ? page.count : PAGE_SIZE
  const visible = preview ? filtered.slice(0, visibleCount) : catalog.models
  const models = onSelectModel ? visible.filter(model => model.connection_slug) : visible
  const hasMore = preview ? filtered.length > visibleCount : catalog.hasMore
  const { fetchMore: fetchPersisted } = catalog
  const fetchMore = useCallback(() => {
    if (!preview) { fetchPersisted(); return }
    setPage(current => ({ key: pageKey, source: previewModels, count: (current.key === pageKey && current.source === previewModels ? current.count : PAGE_SIZE) + PAGE_SIZE }))
  }, [preview, pageKey, previewModels, fetchPersisted])
  useEffect(() => {
    if (!sentinel.current || !hasMore) return
    const observer = new IntersectionObserver(entries => { if (entries[0].isIntersecting) fetchMore() }, { threshold: 0.1 })
    observer.observe(sentinel.current)
    return () => observer.disconnect()
  }, [fetchMore, hasMore])
  const selected = (preview ? previewModels : catalog.models).find(model => model.id === value)
    || (!preview && selection?.id === value && selection.tenantId === tenantId ? selection.model : null)
  const providers = preview ? [...new Set(previewModels.map(model => model.provider).filter(Boolean))].sort() : catalog.availableProviders
  const setFilter = (key, next) => setFilters(current => ({ ...current, [key]: next }))
  const choose = id => {
    const row = models.find(model => model.id === id)
    setSelection({ id, tenantId, model: row })
    if (onSelectModel) onSelectModel(row)
    else onChange(id)
  }
  return <div className="min-w-0 space-y-2 rounded-lg border border-hairline p-3">
    {unavailable && <p role="status" className="text-sm text-warning">{maskBrand(value)} · {t('models.unavailable')}</p>}
    <SearchInput aria-label={t('models.search')} placeholder={t('models.searchPlaceholder')} value={search} onChange={event => setSearch(event.target.value)} />
    <Button variant="secondary" size="sm" className="w-full justify-start text-ash" aria-expanded={expanded} aria-controls={filterId} onClick={() => setExpanded(current => !current)}><SlidersHorizontal aria-hidden="true" />{t('models.filters')}<ChevronDown aria-hidden="true" className={`ml-auto ${expanded ? 'rotate-180' : ''}`} /></Button>
    {expanded && <div id={filterId} className="grid gap-3 py-2 sm:grid-cols-2">
      <Field label={t('models.provider')} size="sm"><Select value={filters.provider} onChange={event => setFilter('provider', event.target.value)}><option value="">{t('models.providersAll')}</option>{providers.map(provider => <option key={provider} value={provider}>{maskBrand(provider)}</option>)}</Select></Field>
      <Field label={t('models.reasoning')} size="sm"><Select value={filters.reasoning} onChange={event => setFilter('reasoning', event.target.value)}><option value="">{t('models.modelsAll')}</option><option value="true">{t('models.supported')}</option><option value="false">{t('models.unsupported')}</option></Select></Field>
      <Field label={t('models.cost')} size="sm"><Select value={filters.free} onChange={event => setFilter('free', event.target.value)}><option value="">{t('models.modelsAll')}</option><option value="true">{t('models.freeModels')}</option><option value="false">{t('models.paidModels')}</option></Select></Field>
      <Field label={t('models.maxOutputPrice')} size="sm"><Input type="number" min="0" step="any" value={filters.maxOutputPrice} onChange={event => setFilter('maxOutputPrice', event.target.value)} /></Field>
      <Field label={t('models.sort')} size="sm"><Select value={filters.sortBy} onChange={event => setFilter('sortBy', event.target.value)}><option value="">{t('models.sortDefault')}</option><option value="name">{t('models.sortName')}</option><option value="provider">{t('models.sortProvider')}</option><option value="input_price">{t('models.sortInputPrice')}</option><option value="output_price">{t('models.sortOutputPrice')}</option></Select></Field>
      <Field label={t('models.order')} size="sm"><Select value={filters.sortDir} onChange={event => setFilter('sortDir', event.target.value)}><option value="asc">{t('models.ascending')}</option><option value="desc">{t('models.descending')}</option></Select></Field>
      <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => { setFilters(EMPTY_FILTERS); setSearch('') }}>{t('models.resetFilters')}</Button>
    </div>}
    <div className="max-h-80 space-y-2 overflow-y-auto" role="group" aria-label={t('models.tenantModels')}>
      <ModelPickerResults {...catalog} models={models} loading={preview ? false : catalog.loading} error={preview ? null : catalog.error} hasMore={hasMore} loadingMore={preview ? false : catalog.loadingMore} value={value} onChange={choose} sentinelRef={sentinel} cards />
    </div>
    {modelReasoning(selected) === false && <p className="border-t border-hairline pt-2 text-xs text-ash">{t('models.noReasoning')}</p>}
  </div>
}
