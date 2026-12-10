import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { maskBrand } from '../utils/brand'
import { Plus, Save, RefreshCw, Search, ToggleLeft, ToggleRight, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import InlineImportJson from '../components/InlineImportJson'
import { apiFetch, createApiError, readApiError } from '../utils_api'
import useAuth from '../hooks/useAuth'
import { hasWhitespace, isMcpTool } from '../components/mcp/helpers'
import {
  entityDescriptionsForForm,
  entityDescriptionsForSave,
  entityShortDescription,
  SHORT_DESCRIPTION_MAX_LEN,
} from '../utils/entity_descriptions'
import {
  buildToolConfigurationsListQuery,
  resolveCategoryFilter,
} from './toolConfigurationsListQuery'
import { useTranslation } from '../localization/useTranslation'
import { adminApiDetail, toolDeletePrompt } from '../localization/adminEntityCopy'

const TOOL_CATEGORY_UNASSIGNED = '__unassigned__'
const DEFAULT_CREATE_CATEGORY = 'general'
const CODE_DEFINED_HINT =
  'This tool is defined in code: the model gets its description and parameters from code whenever the project has attachments, so this card is read-only.'

function canMutateBuiltinTool(tool, isRoot) {
  return (
    Boolean(isRoot)
    && tool?.tenant_id === '__system__'
    && !tool?.code_defined
  )
}

function defaultCreateCategory(categories) {
  const items = Array.isArray(categories) ? categories : []
  if (items.some(c => String(c || '').trim() === DEFAULT_CREATE_CATEGORY)) {
    return DEFAULT_CREATE_CATEGORY
  }
  const firstReal = items
    .map(c => String(c || '').trim())
    .find(c => c && c !== TOOL_CATEGORY_UNASSIGNED)
  return firstReal || DEFAULT_CREATE_CATEGORY
}

function toolCategoryForForm(stored) {
  const trimmed = String(stored ?? '').trim()
  return trimmed || TOOL_CATEGORY_UNASSIGNED
}

function toolCategoryForSave(formCategory) {
  const trimmed = String(formCategory ?? '').trim()
  return trimmed === TOOL_CATEGORY_UNASSIGNED ? '' : trimmed
}

function toolMatchesStatusFilter(tool, statusFilter) {
  const enabled = tool.enabled !== false
  if (statusFilter === 'enabled') return enabled
  if (statusFilter === 'disabled') return !enabled
  return true
}

function emptyForm() {
  return {
    id: '',
    name: '',
    description: '',
    short_description: '',
    long_description: '',
    category: DEFAULT_CREATE_CATEGORY,
    source: 'builtin',
    enabled: true,
    version: '',
  }
}

export default function ToolConfigurations() {
  const t = useTranslation()
  const { user } = useAuth()
  const isRoot = user?.role === 'root'
  const [tools, setTools] = useState([])
  const [categories, setCategories] = useState([])
  const [categoriesError, setCategoriesError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState({})
  const [showCreate, setShowCreate] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [formReadOnly, setFormReadOnly] = useState(false)
  const [form, setForm] = useState(emptyForm())
  const [modalError, setModalError] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('')
  const toolsFetchAbortRef = useRef(null)
  const listFiltersRef = useRef({
    searchQuery: debouncedSearchQuery,
    statusFilter,
    categoryFilter,
  })
  const formIdHasSpaces = hasWhitespace(form.id)

  listFiltersRef.current = {
    searchQuery: debouncedSearchQuery,
    statusFilter,
    categoryFilter,
  }

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearchQuery(searchQuery), 300)
    return () => clearTimeout(timer)
  }, [searchQuery])

  const categorySuggestions = useMemo(() => {
    const set = new Set(categories)
    set.add(DEFAULT_CREATE_CATEGORY)
    const current = (form.category || '').trim()
    if (current) set.add(current)
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [categories, form.category])

  useEffect(() => {
    if (!showCreate || editingId) return
    setForm(f => {
      if ((f.category || '').trim()) return f
      return { ...f, category: defaultCreateCategory(categories) }
    })
  }, [categories, showCreate, editingId])

  const fetchCategories = useCallback(async () => {
    try {
      const res = await apiFetch('/configurations/tools/categories/')
      if (!res.ok) {
        throw await readApiError(res)
      }
      const data = await res.json()
      const items = Array.isArray(data.items) ? data.items : []
      setCategories(items)
      setCategoriesError(null)
      // Drop stale filter so refreshAll → fetchTools does not query a dead category.
      const nextFilter = resolveCategoryFilter(listFiltersRef.current.categoryFilter, items)
      listFiltersRef.current.categoryFilter = nextFilter
      setCategoryFilter(prev => (prev === nextFilter ? prev : nextFilter))
    } catch (err) {
      setCategoriesError(err.message)
    }
  }, [])

  const fetchTools = useCallback(async () => {
    toolsFetchAbortRef.current?.abort()
    const controller = new AbortController()
    toolsFetchAbortRef.current = controller
    const { signal } = controller
    const { searchQuery, statusFilter: status, categoryFilter: category } = listFiltersRef.current

    setLoading(true)
    setError(null)
    try {
      const path = buildToolConfigurationsListQuery({
        searchQuery,
        statusFilter: status,
        categoryFilter: category,
      })
      const res = await apiFetch(path, { signal })
      if (!res.ok) {
        throw await readApiError(res)
      }
      const data = await res.json()
      if (signal.aborted) return
      setTools((data || []).filter(t => !isMcpTool(t)))
    } catch (err) {
      if (err.name === 'AbortError') return
      if (!signal.aborted) setError(err.message)
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }, [])

  // Categories first so a pruned categoryFilter is visible to fetchTools via listFiltersRef.
  const refreshAll = useCallback(async () => {
    await fetchCategories()
    await fetchTools()
  }, [fetchCategories, fetchTools])

  useEffect(() => { fetchCategories() }, [fetchCategories])

  useEffect(() => {
    fetchTools()
    return () => toolsFetchAbortRef.current?.abort()
  }, [debouncedSearchQuery, statusFilter, categoryFilter, fetchTools])

  useEffect(() => () => toolsFetchAbortRef.current?.abort(), [])

  const applyToolRowUpdate = (updated) => {
    const updatedId = updated?.id || updated?._id
    if (!updatedId) return
    setTools(prev => prev.map(t => {
      const rowId = t.id || t._id
      return rowId === updatedId ? updated : t
    }))
  }

  const toggleEnabled = async (tool) => {
    const id = tool.id || tool._id
    setSaving(prev => ({ ...prev, [id]: true }))
    try {
      const res = await apiFetch(`/configurations/tools/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !tool.enabled }),
      })
      if (!res.ok) { throw await readApiError(res) }
      const updated = await res.json()
      const { statusFilter } = listFiltersRef.current
      if (toolMatchesStatusFilter(updated, statusFilter)) {
        applyToolRowUpdate(updated)
      } else {
        setTools(prev => prev.filter(t => (t.id || t._id) !== id))
      }
    } catch (err) {
      alert(t('adminUi.toggleFailed', { value1: adminApiDetail(t, err) }))
      return
    } finally {
      setSaving(prev => ({ ...prev, [id]: false }))
    }
    await fetchTools()
  }

  const openEdit = (tool, { readOnly = false } = {}) => {
    const id = tool.id || tool._id
    setEditingId(id)
    setFormReadOnly(readOnly || !canMutateBuiltinTool(tool, isRoot))
    setForm({
      id,
      name: tool.name || '',
      ...entityDescriptionsForForm(tool),
      category: toolCategoryForForm(tool.category),
      source: 'builtin',
      enabled: tool.enabled !== false,
      version: tool.version || '',
      code_defined: Boolean(tool.code_defined),
    })
    setShowCreate(false)
  }

  const openCreate = () => {
    if (!isRoot) return
    setEditingId(null)
    setFormReadOnly(false)
    setForm({ ...emptyForm(), category: defaultCreateCategory(categories) })
    setShowCreate(true)
  }

  const closeModal = () => {
    setShowCreate(false)
    setEditingId(null)
    setFormReadOnly(false)
    setModalError(null)
  }

  const saveTool = async () => {
    setModalError(null)
    if (formIdHasSpaces) {
      setModalError({ message: t('adminUi.toolIdCannotContainSpacesUseOr') })
      return
    }
    const body = {
      ...form,
      ...entityDescriptionsForSave(form),
      source: 'builtin',
      category: toolCategoryForSave(form.category),
    }
    const id = editingId || form.id
    setSaving(prev => ({ ...prev, modal: true }))
    try {
      let res
      if (editingId) {
        const { id: _id, ...updateBody } = body
        res = await apiFetch(`/configurations/tools/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updateBody),
        })
      } else {
        res = await apiFetch('/configurations/tools/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
      }
      if (!res.ok) {
        const e = await res.json()
        const detail = e.detail
        if (detail && typeof detail === 'object' && detail.code === 'name_conflict') {
          setModalError(detail)
          return
        }
        throw createApiError(res.status, e)
      }
      closeModal()
      await refreshAll()
    } catch (err) {
      setModalError(err)
    } finally {
      setSaving(prev => ({ ...prev, modal: false }))
    }
  }

  const deleteTool = async (tool) => {
    const id = tool.id || tool._id
    if (!confirm(toolDeletePrompt(t, tool, id))) return
    try {
      const res = await apiFetch(`/configurations/tools/${id}`, { method: 'DELETE' })
      if (!res.ok && res.status !== 204) {
        throw await readApiError(res)
      }
    } catch (err) {
      alert(t('adminUi.deleteFailed', { value1: adminApiDetail(t, err) }))
      return
    }
    setTools(prev => prev.filter(t => (t.id || t._id) !== id))
    await refreshAll()
  }

  const clearListFilters = () => {
    setSearchQuery('')
    setDebouncedSearchQuery('')
    setStatusFilter('all')
    setCategoryFilter('')
  }

  const listFiltersActive = Boolean(
    searchQuery.trim() || statusFilter !== 'all' || categoryFilter,
  )

  const canSaveForm = !saving.modal && !formIdHasSpaces && Boolean((form.category || '').trim())

  return (
    <div className="min-h-screen bg-canvas text-ink">

      <main className="max-w-5xl mx-auto px-4 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-xl font-bold shrink-0">{t('adminUi.tools')}</h1>
            <p className="text-xs text-ash mt-1">
              {t('adminUi.builtInToolsOnly')}{' '}
              <Link to="/configurations/mcp-tools" className="text-violet hover:underline">
                {t('adminUi.manageMcpTools')}
              </Link>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <div className="relative w-44 max-w-full">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-ash pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={t('adminUi.search')}
                className="w-full bg-paper border border-control-line rounded pl-8 pr-2 py-1.5 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="bg-paper border border-control-line rounded px-2 py-1.5 text-xs"
              aria-label={t('adminUi.statusFilter')}
            >
              <option value="all">{t('adminUi.allStatuses')}</option>
              <option value="enabled">{t('adminUi.enabled')}</option>
              <option value="disabled">{t('adminUi.disabledLabel')}</option>
            </select>
            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              className="bg-paper border border-control-line rounded px-2 py-1.5 text-xs max-w-[12rem]"
              aria-label={t('adminUi.categoryFilter')}
            >
              <option value="">{t('adminUi.allCategories')}</option>
              {categories.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            {listFiltersActive && (
              <button
                type="button"
                onClick={clearListFilters}
                className="px-2 py-1.5 text-xs text-ash hover:text-ink"
              >
                {t('adminUi.clearFilters')}
              </button>
            )}
            <button
              type="button"
              onClick={refreshAll}
              className="px-3 py-1.5 text-xs bg-paper border border-hairline hover:bg-mist-soft rounded flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" /> {t('adminUi.refresh')}
            </button>
            {isRoot && (
              <>
                <InlineImportJson kind="tools" onImported={refreshAll} />
                <button
                  type="button"
                  onClick={openCreate}
                  className="px-3 py-1.5 text-xs bg-action text-action-fg hover:bg-action-hover rounded flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> {t('adminUi.newTool')}
                </button>
              </>
            )}
          </div>
        </div>

        {error && (
          <div className="bg-danger-soft border border-danger-line text-danger px-4 py-2 rounded mb-4 text-sm">{maskBrand(error)}</div>
        )}
        {categoriesError && (
          <div className="bg-warning-soft border border-warning-line text-warning px-4 py-2 rounded mb-4 text-sm">
            {t('adminUi.couldNotLoadToolCategories')} {maskBrand(categoriesError)}
          </div>
        )}
        {loading && <div className="text-ash text-sm">{t('adminUi.loading')}</div>}

        <div
          className={`bg-paper border border-hairline rounded-lg overflow-x-auto overflow-y-hidden${loading ? ' opacity-60' : ''}`}
          aria-busy={loading || undefined}
        >
          <table className="w-full min-w-[800px] text-sm">
            <thead>
              <tr className="text-xs text-ash border-b border-hairline">
                <th className="text-left px-4 py-2">{t('adminUi.identifier')}</th>
                <th className="text-left px-4 py-2">{t('adminUi.a2AConfigurations.name')}</th>
                <th className="text-left px-4 py-2">{t('adminUi.summary')}</th>
                <th className="text-left px-4 py-2">{t('adminUi.category')}</th>
                <th className="text-left px-4 py-2">{t('adminUi.version')}</th>
                <th className="text-left px-4 py-2">{t('adminUi.source')}</th>
                <th className="text-center px-4 py-2">{t('adminUi.enabled')}</th>
                <th className="text-right px-4 py-2">{t('adminUi.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {tools.map(tool => {
                const id = tool.id || tool._id
                const mutable = canMutateBuiltinTool(tool, isRoot)
                const isSystem = tool.tenant_id === '__system__'
                return (
                  <tr key={id} className="border-b border-hairline hover:bg-mist-soft">
                    <td className="px-4 py-2 font-mono text-xs">{id}</td>
                    <td className="px-4 py-2">
                      <span className="inline-flex items-center gap-2">
                        {maskBrand(tool.name)}
                        {isSystem && (
                          <span className="text-xs px-2 py-0.5 rounded bg-mist text-ash">
                            {t('adminUi.system')}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-ash text-xs max-w-[200px] truncate">{maskBrand(entityShortDescription(tool)) || '—'}</td>
                    <td className="px-4 py-2">
                      <span className="text-xs bg-mist px-2 py-0.5 rounded">{maskBrand(toolCategoryForForm(tool.category))}</span>
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-ash">{tool.version || '—'}</td>
                    <td className="px-4 py-2">
                      <span className="text-xs px-2 py-0.5 rounded bg-mist text-graphite">{tool.source}</span>
                    </td>
                    <td className="px-4 py-2 text-center">
                      {mutable ? (
                        <button
                          type="button"
                          onClick={() => toggleEnabled(tool)}
                          disabled={loading || saving[id]}
                          className="inline-flex items-center disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {tool.enabled
                            ? <ToggleRight className="w-5 h-5 text-success" />
                            : <ToggleLeft className="w-5 h-5 text-ash" />}
                        </button>
                      ) : (
                        <span className="inline-flex items-center opacity-60" title={t('adminUi.readOnly')}>
                          {tool.enabled
                            ? <ToggleRight className="w-5 h-5 text-success" />
                            : <ToggleLeft className="w-5 h-5 text-ash" />}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2 min-w-[110px]">
                        {mutable ? (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(tool)}
                              disabled={loading}
                              className="px-2 py-1 text-xs text-graphite hover:text-ink disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {t('adminUi.edit')}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteTool(tool)}
                              disabled={loading}
                              className="px-2 py-1 text-xs text-danger hover:text-danger/80 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {t('adminUi.delete')}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openEdit(tool, { readOnly: true })}
                            disabled={loading}
                            className="px-2 py-1 text-xs text-graphite hover:text-ink disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            {t('adminUi.view')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!loading && !error && tools.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-ash">{t('adminUi.noBuiltInToolsFound')}</td></tr>
              )}
              {!loading && error && tools.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-ash">{t('adminUi.failedToLoadTools')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>

      {(showCreate || editingId) && (
        <div className="fixed inset-0 bg-scrim/20 flex items-center justify-center z-50 p-2 overflow-y-auto">
          <div className="bg-paper border border-hairline rounded-lg w-full max-w-2xl p-6 my-4">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">
                {showCreate ? t('adminUi.newTool') : formReadOnly ? t('adminUi.viewTool') : t('adminUi.editTool')}
              </h2>
              <button type="button" onClick={closeModal}><X className="w-5 h-5 text-ash hover:text-ink" /></button>
            </div>
            {form.code_defined && (
              <div className="mb-3 bg-canvas border border-hairline text-graphite rounded px-3 py-2 text-xs">
                {CODE_DEFINED_HINT}
              </div>
            )}
            <div className="space-y-3">
              <label className="block">
                <span className="text-xs text-ash">{t('adminUi.identifier')}</span>
                <input
                  type="text"
                  value={form.id}
                  disabled={!!editingId || formReadOnly}
                  onChange={e => setForm(f => ({ ...f, id: e.target.value }))}
                  className={`w-full bg-paper border rounded px-2 py-1.5 text-sm mt-1 disabled:opacity-50 ${
                    formIdHasSpaces ? 'border-danger' : 'border-control-line'
                  }`}
                />
                {formIdHasSpaces && (
                  <p className="mt-1 text-xs text-danger">{t('adminUi.toolIdCannotContainSpacesUseOr')}</p>
                )}
              </label>
              <label className="block">
                <span className="text-xs text-ash">{t('adminUi.a2AConfigurations.name')}</span>
                <input
                  type="text"
                  value={form.name}
                  disabled={!!editingId || formReadOnly}
                  onChange={e => { setForm(f => ({ ...f, name: e.target.value })); setModalError(null) }}
                  className={`w-full bg-paper border rounded px-2 py-1.5 text-sm mt-1 disabled:opacity-50 ${
                    modalError?.code === 'name_conflict' ? 'border-warning' : 'border-control-line'
                  }`}
                />
              </label>
              {modalError && (
                <div className="bg-danger-soft border border-danger-line text-danger rounded px-3 py-2 text-xs space-y-1.5">
                  <p>{adminApiDetail(t, modalError)}</p>
                  {modalError.code === 'name_conflict' && modalError.suggested_name && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-ash">{t('adminUi.suggestedName')}</span>
                      <code className="bg-mist px-1.5 py-0.5 rounded font-mono">{maskBrand(modalError.suggested_name)}</code>
                      <button
                        type="button"
                        onClick={() => { setForm(f => ({ ...f, name: modalError.suggested_name })); setModalError(null) }}
                        className="px-2 py-0.5 bg-action hover:bg-action-hover text-action-fg rounded text-xs"
                      >
                        {t('adminUi.useThisName')}
                      </button>
                    </div>
                  )}
                </div>
              )}
              <label className="block">
                <span className="text-xs text-ash">{t('adminUi.shortDescription')}</span>
                <input
                  type="text"
                  maxLength={SHORT_DESCRIPTION_MAX_LEN}
                  value={form.short_description}
                  disabled={formReadOnly}
                  onChange={e => setForm(f => ({ ...f, short_description: e.target.value }))}
                  className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm mt-1 disabled:bg-mist-soft disabled:text-ash"
                />
              </label>
              <label className="block">
                <span className="text-xs text-ash">{t('adminUi.longDescription')}</span>
                <textarea
                  value={form.long_description}
                  disabled={formReadOnly}
                  onChange={e => setForm(f => ({ ...f, long_description: e.target.value }))}
                  placeholder={t('adminUi.optionalDetails')}
                  rows={3}
                  className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm mt-1 disabled:bg-mist-soft disabled:text-ash"
                />
              </label>
              <label className="block">
                <span className="text-xs text-ash">{t('adminUi.category')}</span>
                <input
                  type="text"
                  list="tool-category-suggestions"
                  value={form.category}
                  disabled={formReadOnly}
                  onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                  placeholder={DEFAULT_CREATE_CATEGORY}
                  className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm mt-1 disabled:bg-mist-soft disabled:text-ash"
                />
                <datalist id="tool-category-suggestions">
                  {categorySuggestions.map(c => <option key={c} value={c} />)}
                </datalist>
                <p className="mt-1 text-xs text-ash">
                  {t('adminUi.pickFromTheDictionaryOrTypeA')}
                </p>
              </label>
              <label className="block">
                <span className="text-xs text-ash">{t('adminUi.version')}</span>
                <input
                  type="text"
                  maxLength={32}
                  value={form.version}
                  disabled={formReadOnly}
                  onChange={e => setForm(f => ({ ...f, version: e.target.value }))}
                  placeholder="e.g. 1.0.0"
                  className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm mt-1 disabled:bg-mist-soft disabled:text-ash"
                />
              </label>
              <label className={`flex items-center gap-2 ${formReadOnly ? 'opacity-60' : 'cursor-pointer'}`}>
                <input
                  type="checkbox"
                  checked={form.enabled}
                  disabled={formReadOnly}
                  onChange={e => setForm(f => ({ ...f, enabled: e.target.checked }))}
                  className="accent-ink"
                />
                <span className="text-sm">{t('adminUi.enabled')}</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button type="button" onClick={closeModal} className="px-4 py-2 text-xs bg-paper border border-hairline hover:bg-mist-soft rounded">
                {formReadOnly ? t('adminUi.close') : t('adminUi.cancel')}
              </button>
              {!formReadOnly && (
                <button
                  type="button"
                  onClick={saveTool}
                  disabled={!canSaveForm}
                  className="px-4 py-2 text-xs bg-action text-action-fg hover:bg-action-hover rounded flex items-center gap-1 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" /> {saving.modal ? t('adminUi.saving') : editingId ? t('adminUi.update') : t('adminUi.create')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
