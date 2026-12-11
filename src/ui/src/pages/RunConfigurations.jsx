import { useEffect, useMemo, useRef, useState, forwardRef, useImperativeHandle} from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Copy, Plus, RefreshCw, Save, Search, Trash2, X } from 'lucide-react'
import ModelPicker from '../components/ModelPicker'
import { modelConfigUrl } from '../utils/modelConfigUrl'
import { apiFetch, apiJson, readApiError } from '../utils_api'
import { useTranslation } from '../localization/useTranslation'
import { useErrorMessage } from '../localization/useErrorMessage'
import { apiRepairDetail } from '../localization/apiError'
import { maskBrand } from '../utils/brand'
import { notify } from '../utils_notify'
import useAuth from '../hooks/useAuth'
import {
  getReasoningControlMode,
  getReasoningEffortOptions,
  getTemperatureControlState,
  resolveRunAgentModel,
} from './agentConfigurationState'
import {
  entityDescriptionsForForm,
  entityDescriptionsForSave,
  entityShortDescription,
  SHORT_DESCRIPTION_MAX_LEN,
} from '../utils/entity_descriptions'
import {
  buildRunConfigPutBody,
  normalizeSpendLimitUsd,
} from './runConfigurationsSpend'

export {
  buildRunConfigPutBody,
  normalizeSpendLimitUsd,
  spendLimitPutFields,
  withSpendLimitPutFields,
} from './runConfigurationsSpend'

function emptyRunConfig() {
  return {
    _id: '',
    name: '',
    description: '',
    short_description: '',
    long_description: '',
    is_default: false,
    approval_mode: '',
    spend_limit_usd: null,
    models: {},
    agent_configs: {},
    _isNew: true,
  }
}

function normalizeRunConfig(item) {
  const spendLimitUsd = normalizeSpendLimitUsd(item?.spend_limit_usd)
  return {
    _id: item?._id || '',
    name: item?.name || '',
    ...entityDescriptionsForForm(item),
    is_default: !!item?.is_default,
    approval_mode: item?.approval_mode || '',
    spend_limit_usd: spendLimitUsd,
    _loaded_spend_limit_usd: spendLimitUsd,
    tenant_id: item?.tenant_id || null,
    models: item?.models || {},
    agent_configs: item?.agent_configs || {},
    identity_locked: !!item?.identity_locked,
    _isNew: false,
  }
}

function buildCleanAgentConfigs(configs) {
  if (!configs || typeof configs !== 'object') return {}
  const result = {}
  for (const [agentId, cfg] of Object.entries(configs)) {
    const id = agentId?.trim()
    if (!id) continue
    const entry = {}
    if (typeof cfg?.model === 'string' && cfg.model.trim()) entry.model = cfg.model.trim()
    if (cfg?.reasoning_effort) entry.reasoning_effort = cfg.reasoning_effort
    if (typeof cfg?.temperature === 'number') entry.temperature = cfg.temperature
    if (typeof cfg?.step_limit === 'number' && cfg.step_limit >= 1) entry.step_limit = cfg.step_limit
    result[id] = entry
  }
  return result
}

// ─── AddAgentButton ───────────────────────────────────────────────────────────
function AddAgentButton({ suggestions, existing, onAdd }) {
  const t = useTranslation()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const ref = useRef(null)

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return suggestions.filter(s => !existing.includes(s) && s.toLowerCase().includes(q))
  }, [suggestions, existing, search])

  useEffect(() => {
    if (!open) { setSearch(''); return }
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const handleAdd = (id) => {
    const trimmed = id?.trim()
    if (!trimmed) return
    onAdd(trimmed)
    setOpen(false)
    setSearch('')
  }

  const canAddCustom = search.trim() && !filtered.includes(search.trim()) && !existing.includes(search.trim())

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs bg-action hover:bg-action-hover rounded text-action-fg"
      >
        <Plus className="w-3.5 h-3.5" />
        {t('workflowUi.runs.addAgent')}
      </button>

      {open && (
        <div className="absolute z-50 mt-1 left-0 w-64 bg-paper border border-hairline rounded-lg shadow-xl">
          <div className="relative border-b border-hairline">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ash" />
            <input
              autoFocus
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && search.trim()) handleAdd(search.trim()) }}
              placeholder={t('workflowUi.runs.searchAgents')}
              className="w-full bg-transparent pl-8 pr-3 py-2 text-sm text-ink focus-visible:outline-offset-[-2px]"
            />
          </div>
          <div className="max-h-48 overflow-y-auto">
            {filtered.map(s => (
              <button
                key={s}
                type="button"
                onClick={() => handleAdd(s)}
                className="w-full text-left px-3 py-2 text-sm text-ink hover:bg-mist-soft"
              >
                {s}
              </button>
            ))}
            {canAddCustom && (
              <button
                type="button"
                onClick={() => handleAdd(search.trim())}
                className="w-full text-left px-3 py-2 text-sm text-info hover:bg-mist-soft border-t border-hairline"
              >
                {t('workflowUi.runs.addCustom', { name: search.trim() })}
              </button>
            )}
            {filtered.length === 0 && !canAddCustom && (
              <div className="px-3 py-3 text-xs text-ash text-center">
                {existing.length > 0 && suggestions.every(s => existing.includes(s))
                  ? t('workflowUi.runs.allAgentsAdded')
                  : t('workflowUi.runs.noMatchingAgents')}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── AgentConfigCard ──────────────────────────────────────────────────────────
function AgentConfigCard({
  agentId,
  cfg,
  onUpdate,
  onRemove,
  isUnknown = false,
  fallbackModel,
  agentModel,
  tenantId,
}) {
  const t = useTranslation()
  const errorMessage = useErrorMessage()
  const [modelConfig, setModelConfig] = useState(null)
  const [modelConfigError, setModelConfigError] = useState('')
  const effectiveModel = resolveRunAgentModel({
    overrideModel: cfg?.model,
    fallbackModel,
    agentModel,
  })
  const tempSet = cfg?.temperature != null
  const temperature = modelConfig?.temperature
  const temperatureControl = getTemperatureControlState(
    temperature,
    cfg?.temperature,
  )
  const forcedTemperature = temperature?.forced
  const minTemperature = forcedTemperature ?? temperature?.min ?? 0
  const maxTemperature = forcedTemperature ?? temperature?.max ?? 2
  const reasoning = modelConfig?.reasoning
  const controlMode = getReasoningControlMode(reasoning)
  const reasoningEfforts = getReasoningEffortOptions(reasoning)
  const selectedEffort = cfg?.reasoning_effort || ''
  const selectedEffortIsUnsupported = Boolean(
    selectedEffort && !reasoningEfforts.includes(selectedEffort),
  )
  const showReasoning = controlMode !== 'hidden' || Boolean(selectedEffort)
  const useEffortSelect = controlMode === 'effort-select' || controlMode === 'hidden'

  useEffect(() => {
    const controller = new AbortController()
    setModelConfig(null)
    setModelConfigError('')
    if (!effectiveModel) return () => controller.abort()

    apiJson(modelConfigUrl(effectiveModel, tenantId), { signal: controller.signal })
      .then((nextConfig) => {
        if (!controller.signal.aborted) setModelConfig(nextConfig)
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setModelConfigError(error)
      })

    return () => controller.abort()
  }, [effectiveModel, tenantId])

  return (
    <div className={`border rounded-lg p-4 bg-canvas ${isUnknown ? 'border-warning-line' : 'border-hairline'}`}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-medium text-info">{agentId}</span>
          {isUnknown && (
            <span title={t('workflowUi.runs.unknownAgentHelp')} className="flex items-center gap-1 text-xs text-warning">
              <AlertTriangle className="w-3 h-3" /> {t('workflowUi.runs.unknownId')}
            </span>
          )}
        </div>
        <button type="button" onClick={onRemove} aria-label={t('workflowUi.runs.removeAgent', { id: agentId })} className="text-ash hover:text-danger/80 transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <span className="text-xs text-ash block mb-1">{t('workflowUi.runs.model')}</span>
          <ModelPicker tenantId={tenantId} value={cfg?.model || ''} onChange={v => onUpdate('model', v)} />
          {!cfg?.model && effectiveModel && (
            <span className="text-xs text-ash">{t('workflowUi.runs.inheritedModel', { model: effectiveModel })}</span>
          )}
        </div>

        {showReasoning && <div>
          <span className="text-xs text-ash block mb-1">{t('workflowUi.runs.reasoningEffort')}</span>
          {useEffortSelect ? (
            <>
              <select
                value={selectedEffort}
                onChange={e => onUpdate('reasoning_effort', e.target.value || null)}
                disabled={!modelConfig}
                className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm text-ink"
              >
                <option value="">
                  {reasoning?.default_effort
                    ? t('workflowUi.runs.modelDefault', { effort: t(`models.effortValue.${reasoning.default_effort}`, { defaultValue: reasoning.default_effort }) })
                    : t('workflowUi.runs.agentOrModelDefault')}
                </option>
                {selectedEffortIsUnsupported && (
                  <option value={selectedEffort} disabled>
                    {t('workflowUi.runs.unsupportedEffort', { effort: t(`models.effortValue.${selectedEffort}`, { defaultValue: selectedEffort }) })}
                  </option>
                )}
                {reasoningEfforts.map(effort => (
                  <option key={effort} value={effort}>{t(`models.effortValue.${effort}`, { defaultValue: effort })}</option>
                ))}
              </select>
              {reasoning?.mandatory && (
                <span className="text-xs text-ash">{t('workflowUi.runs.reasoningRequired')}</span>
              )}
            </>
          ) : (
            <>
              <label className="flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={Boolean(selectedEffort)}
                  disabled={!modelConfig}
                  onChange={e => onUpdate(
                    'reasoning_effort',
                    e.target.checked ? (reasoning?.default_effort || 'medium') : null,
                  )}
                  className="accent-ink"
                />
                {t('workflowUi.runs.enableReasoning')}
              </label>
              <span className="text-xs text-ash">{t('workflowUi.runs.noEffortSelector')}</span>
            </>
          )}
        </div>}


        <div>
          <span className="text-xs text-ash block mb-1">
            {tempSet ? t('workflowUi.runs.temperatureValue', { value: cfg.temperature }) : t('workflowUi.runs.temperature')}
          </span>
          <div className="flex items-center gap-2 mt-1">
            <input
              type="checkbox" checked={tempSet}
              disabled={temperatureControl.disabled}
              onChange={e => onUpdate(
                'temperature',
                e.target.checked
                  ? (forcedTemperature ?? Math.min(maxTemperature, Math.max(minTemperature, 1)))
                  : null,
              )}
              className="accent-ink shrink-0"
            />
            {tempSet ? (
              <input
                type="range" min={minTemperature} max={maxTemperature} step="0.1"
                value={temperatureControl.displayValue}
                disabled={temperatureControl.disabled}
                onChange={e => onUpdate('temperature', parseFloat(e.target.value))}
                className="w-full accent-ink disabled:opacity-50"
              />
            ) : (
              <span className="text-xs text-ash italic">{t('workflowUi.runs.agentDefault')}</span>
            )}
          </div>
          {temperature?.supported === false && (
            <span className="text-xs text-ash">{t('workflowUi.runs.unsupportedTemperature')}</span>
          )}
          {forcedTemperature != null && (
            <span className="text-xs text-ash">{t('workflowUi.runs.fixedTemperature', { value: forcedTemperature })}</span>
          )}
          {(temperatureControl.unsupportedValue || temperatureControl.forcedMismatch) && (
            <button
              type="button"
              onClick={() => onUpdate(
                'temperature',
                temperatureControl.forcedMismatch ? forcedTemperature : null,
              )}
              className="block text-xs text-info hover:text-info/80"
            >
              {temperatureControl.forcedMismatch ? t('workflowUi.runs.useRequiredValue') : t('workflowUi.runs.useModelDefault')}
            </button>
          )}
        </div>

        <div>
          <span className="text-xs text-ash block mb-1">{t('workflowUi.runs.stepLimit')}</span>
          <input
            type="number" min="1"
            value={cfg?.step_limit ?? ''}
            onChange={e => onUpdate('step_limit', e.target.value ? parseInt(e.target.value, 10) : null)}
            placeholder={t('workflowUi.runs.agentDefault')}
            className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm text-ink"
          />
        </div>
      </div>
      {modelConfigError && <p className="mt-2 text-xs text-danger">{errorMessage(modelConfigError, 'workflowUi.runs.modelLoadFailed')}</p>}
    </div>
  )
}

// ─── AgentConfigsEditor ───────────────────────────────────────────────────────
const AgentConfigsEditor = forwardRef(function AgentConfigsEditor({
  value,
  onChange,
  agentSuggestions,
  agentDefaults,
  fallbackModel,
  tenantId,
}, ref) {
  const t = useTranslation()
  const [mode, setMode] = useState('visual')
  const [jsonText, setJsonText] = useState('')
  const [jsonError, setJsonError] = useState(null)

  useImperativeHandle(ref, () => ({
    flush: () => {
      if (mode !== 'json') return { ok: true, value: null }
      try {
        const parsed = JSON.parse(jsonText)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setJsonError('workflowUi.runs.jsonObjectRequired')
          return { ok: false, value: null }
        }
        onChange(parsed)
        setJsonError(null)
        return { ok: true, value: parsed }
      } catch {
        setJsonError('workflowUi.runs.invalidJson')
        return { ok: false, value: null }
      }
    }
  }), [mode, jsonText, onChange])

  const switchToJson = () => {
    setJsonText(JSON.stringify(value, null, 2))
    setJsonError(null)
    setMode('json')
  }

  const applyJson = () => {
    try {
      const parsed = JSON.parse(jsonText)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setJsonError('workflowUi.runs.jsonObjectRequired')
        return
      }
      onChange(parsed)
      setJsonError(null)
      setMode('visual')
    } catch {
      setJsonError('workflowUi.runs.invalidJson')
    }
  }

  const addAgent = (agentId) => {
    if (!agentId || Object.prototype.hasOwnProperty.call(value, agentId)) return
    onChange({ ...value, [agentId]: { model: '', reasoning_effort: null, temperature: null, step_limit: null } })
  }

  const removeAgent = (agentId) => {
    const next = { ...value }
    delete next[agentId]
    onChange(next)
  }

  const updateAgent = (agentId, field, val) => {
    onChange({ ...value, [agentId]: { ...(value[agentId] || {}), [field]: val } })
  }

  const existing = Object.keys(value)

  return (
    <div>
      {/* Tab bar */}
      <div className="flex items-center gap-2 mb-3">
        <div className="flex rounded border border-control-line">
          <button
            type="button"
            onClick={() => mode === 'json' ? applyJson() : undefined}
            className={`rounded-l px-3 py-1 text-xs ${mode === 'visual' ? 'bg-ink text-ink-fg' : 'bg-paper text-graphite hover:bg-mist-soft'}`}
          >
            {t('workflowUi.runs.visual')}
          </button>
          <button
            type="button"
            onClick={() => mode === 'visual' ? switchToJson() : undefined}
            className={`rounded-r px-3 py-1 text-xs ${mode === 'json' ? 'bg-ink text-ink-fg' : 'bg-paper text-graphite hover:bg-mist-soft'}`}
          >
            JSON
          </button>
        </div>

        {mode === 'visual' && (
          <AddAgentButton
            suggestions={agentSuggestions}
            existing={existing}
            onAdd={addAgent}
          />
        )}

        {mode === 'json' && (
          <span className="text-xs text-ash">{t('workflowUi.runs.applyJsonHelp')}</span>
        )}
      </div>

      {/* Visual mode */}
      {mode === 'visual' && (
        <div className="space-y-3">
          {existing.length === 0 && (
            <div className="text-sm text-ash py-4 text-center border border-dashed border-hairline rounded-lg">
              {t('workflowUi.runs.noOverrides')}
            </div>
          )}
          {existing.map(agentId => (
            <AgentConfigCard
              tenantId={tenantId}
              key={agentId}
              agentId={agentId}
              cfg={value[agentId]}
              onUpdate={(field, val) => updateAgent(agentId, field, val)}
              onRemove={() => removeAgent(agentId)}
              isUnknown={agentSuggestions.length > 0 && !agentSuggestions.includes(agentId)}
              fallbackModel={fallbackModel}
              agentModel={agentDefaults[agentId]?.model}
            />
          ))}
        </div>
      )}

      {/* JSON mode */}
      {mode === 'json' && (
        <div>
          <textarea
            value={jsonText}
            onChange={e => { setJsonText(e.target.value); setJsonError(null) }}
            rows={Math.max(8, existing.length * 7)}
            className="code-input w-full resize-y rounded-lg border p-3 font-mono text-xs"
            spellCheck={false}
          />
          {jsonError && (
            <div className="mt-1 text-xs text-danger">{t(jsonError)}</div>
          )}
        </div>
      )}
    </div>
  )
})
// ─── Main page ────────────────────────────────────────────────────────────────
export default function RunConfigurations() {
  const t = useTranslation()
  const errorMessage = useErrorMessage()
  const [items, setItems] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const agentConfigsEditorRef = useRef(null)
  const savingRef = useRef(false)
  const listFetchGen = useRef(0)
  const [agentSuggestions, setAgentSuggestions] = useState([])
  const [agentDefaults, setAgentDefaults] = useState({})
  const { user: currentUser } = useAuth()
  const isRoot = currentUser?.role === 'root'
  const selected = useMemo(
    () => items.find(x => x._id === selectedId) || null,
    [items, selectedId]
  )
  const isSystemConfig = selected?.tenant_id === '__system__'
  const modelTenantId = isRoot ? (selected?.tenant_id || '__system__') : undefined
  const isTenantOverride =
    !!selected && !selected._isNew && selected.tenant_id && selected.tenant_id !== '__system__'
  const nameLocked =
    !!selected?.identity_locked || (isSystemConfig && !isRoot)
  const canDelete =
    !!selected && (selected._isNew || isRoot || (isTenantOverride && selected.tenant_id === currentUser?.tenant_id))

  // Load agent ids for autocomplete
  useEffect(() => {
    apiFetch('/configurations/agents/')
      .then(r => r.ok ? r.json() : [])
      .then(data => {
        const agents = data || []
        setAgentSuggestions(agents.map(a => a.id || a._id).filter(Boolean).sort())
        setAgentDefaults(Object.fromEntries(
          agents
            .map(agent => [agent.id || agent._id, agent])
            .filter(([id]) => Boolean(id)),
        ))
      })
      .catch(() => {})
  }, [])

  const loadConfigs = async ({ preferName, preferTenantId, preferId } = {}) => {
    const gen = ++listFetchGen.current
    setLoading(true)
    try {
      const res = await apiFetch('/configurations/run-configurations/')
      if (gen !== listFetchGen.current) return
      if (!res.ok) throw await readApiError(res)
      const data = await res.json()
      if (gen !== listFetchGen.current) return
      const normalized = (data || []).map(normalizeRunConfig)
      setItems(normalized)
      const prefer = typeof preferName === 'string' ? preferName.trim() : ''
      const preferTenant =
        typeof preferTenantId === 'string' ? preferTenantId.trim() : ''
      const pinned = typeof preferId === 'string' ? preferId.trim() : ''
      if (normalized.length > 0) {
        setSelectedId(prev => {
          if (pinned && normalized.some(x => x._id === pinned)) return pinned
          if (prev && normalized.some(x => x._id === prev)) return prev
          // After Delete the UUID is gone. Root lists many same-Name rows across
          // tenants — rematch in the deleted document's tenant, then system twin.
          if (prefer) {
            const nameMatch = (x) =>
              (typeof x.name === 'string' ? x.name.trim() : '') === prefer
            if (preferTenant) {
              const scoped = normalized.find(
                x => nameMatch(x) && x.tenant_id === preferTenant
              )
              if (scoped?._id) return scoped._id
              const systemTwin = normalized.find(
                x => nameMatch(x) && x.tenant_id === '__system__'
              )
              if (systemTwin?._id) return systemTwin._id
            } else {
              const byName = normalized.find(nameMatch)
              if (byName?._id) return byName._id
            }
          }
          return normalized[0]._id
        })
      } else {
        setSelectedId(null)
      }
    } catch (err) {
      if (gen !== listFetchGen.current) return
      notify({ title: errorMessage(err, 'workflowUi.runs.loadFailed'), variant: 'error' })
    } finally {
      if (gen === listFetchGen.current) setLoading(false)
    }
  }

  useEffect(() => { loadConfigs() }, [])

  const updateSelected = (patch) => {
    setItems(prev => prev.map(item => item._id !== selectedId ? item : { ...item, ...patch }))
  }

  const addNew = () => {
    const draftKey = `draft_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
    const draft = { ...emptyRunConfig(), _id: draftKey, _isNew: true }
    setItems(prev => [draft, ...prev])
    setSelectedId(draftKey)
  }

  const saveSelected = async () => {
    if (!selected || savingRef.current || saving) return
    const configName = selected.name?.trim()
    const isNew = !!selected._isNew
    const configId = selected._id?.trim()

    if (!isNew && !configId) {
      notify({ title: t('workflowUi.runs.validationError'), message: t('workflowUi.runs.idRequired'), variant: 'error' })
      return
    }
    if (!configName) {
      notify({ title: t('workflowUi.runs.validationError'), message: t('workflowUi.runs.nameRequired'), variant: 'error' })
      return
    }
    const flushResult = agentConfigsEditorRef.current?.flush()
    if (flushResult?.ok === false) {
      notify({ title: t('workflowUi.runs.validationError'), message: t('workflowUi.runs.invalidAgentConfigs'), variant: 'error' })
      return
    }
    const agentConfigs = flushResult?.value ?? selected.agent_configs
    const cleanAgentConfigs = buildCleanAgentConfigs(agentConfigs)
    
    if (agentSuggestions.length > 0) {
      const unknownAgents = Object.keys(cleanAgentConfigs).filter(id => !agentSuggestions.includes(id))
      if (unknownAgents.length > 0) {
        notify({ title: t('workflowUi.runs.validationError'), message: t('workflowUi.runs.unknownAgents', { ids: unknownAgents.join(', ') }), variant: 'error' })
        return
      }
    }

    const descriptions = entityDescriptionsForSave(selected)
    const spendLimitUsd = normalizeSpendLimitUsd(selected.spend_limit_usd)
    const createPayload = {
      name: configName,
      ...descriptions,
      is_default: !!selected.is_default,
      approval_mode: selected.approval_mode || null,
      spend_limit_usd: spendLimitUsd,
      models: selected.models || {},
      agent_configs: cleanAgentConfigs,
    }

    const updatePayload = buildRunConfigPutBody({
      name: configName,
      descriptions,
      is_default: selected.is_default,
      approval_mode: selected.approval_mode,
      models: selected.models,
      agent_configs: cleanAgentConfigs,
      spendLimitUsd,
      loadedSpendLimitUsd: selected._loaded_spend_limit_usd,
    })

    savingRef.current = true
    setSaving(true)
    try {
      const res = await apiFetch(
        isNew
          ? '/configurations/run-configurations/'
          : `/configurations/run-configurations/${encodeURIComponent(configId)}`,
        {
          method: isNew ? 'POST' : 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(isNew ? createPayload : updatePayload),
        }
      )
      if (!res.ok) throw await readApiError(res)
      const saved = await res.json().catch(() => null)
      const nextId = saved?._id || configId
      notify({ title: t('workflowUi.runs.saved'), message: t('workflowUi.runs.configSaved', { name: maskBrand(configName) }), variant: 'success' })
      await loadConfigs({ preferId: nextId })
      if (nextId) setSelectedId(nextId)
    } catch (err) {
      notify({
        title: errorMessage(err, 'workflowUi.runs.saveFailed'),
        message: apiRepairDetail(err, 409, 422),
        variant: 'error',
      })
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const deleteSelected = async () => {
    if (!selected) return
    if (selected._isNew) {
      const nextItems = items.filter(x => x._id !== selected._id)
      setItems(nextItems)
      setSelectedId(nextItems[0]?._id || null)
      return
    }
    if (!window.confirm(t('workflowUi.runs.confirmDelete', { name: maskBrand(selected.name) }))) return
    const deletedName = typeof selected.name === 'string' ? selected.name.trim() : ''
    const deletedTenant =
      typeof selected.tenant_id === 'string' ? selected.tenant_id.trim() : ''
    try {
      const res = await apiFetch(
        `/configurations/run-configurations/${encodeURIComponent(selected._id)}`,
        { method: 'DELETE' }
      )
      if (!res.ok) throw await readApiError(res)
      notify({ title: t('workflowUi.runs.deleted'), message: t('workflowUi.runs.configDeleted', { name: maskBrand(selected.name) }), variant: 'success' })
      await loadConfigs({
        preferName: deletedName,
        preferTenantId: deletedTenant,
      })
    } catch (err) {
      notify({ title: errorMessage(err, 'workflowUi.runs.deleteFailed'), variant: 'error' })
    }
  }

  const cloneSelected = () => {
    if (!selected) return
    const draftKey = `draft_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
    const clone = {
      _id: draftKey,
      name: `Copy of ${selected.name || 'run configuration'}`,
      // selected is already form-normalized; copy the full triple so Save does not wipe.
      ...entityDescriptionsForForm(selected),
      is_default: false,
      approval_mode: selected.approval_mode || '',
      spend_limit_usd: normalizeSpendLimitUsd(selected.spend_limit_usd),
      models: structuredClone(selected.models),
      agent_configs: structuredClone(selected.agent_configs),
      _isNew: true,
    }
    setItems(prev => [clone, ...prev])
    setSelectedId(draftKey)
  }

  return (
    <div className="min-h-screen bg-canvas">
      <div className="px-8 py-6 border-b border-hairline">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-ink">{t('workflowUi.runs.title')}</h1>
            <p className="text-ash mt-1">{t('workflowUi.runs.summary')}</p>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto p-8">
        <div className="mb-6 flex items-center gap-3">
          <Link to="/" className="inline-flex items-center gap-2 text-sm text-graphite hover:text-ink">
            <ArrowLeft className="w-4 h-4" />
            {t('workflowUi.runs.backHome')}
          </Link>

          <button
            onClick={addNew}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-action hover:bg-action-hover text-action-fg"
          >
            <Plus className="w-4 h-4" /> {t('workflowUi.runs.new')}
          </button>

          <button
            onClick={saveSelected}
            disabled={!selected || saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-action hover:bg-action-hover disabled:bg-mist disabled:text-ash disabled:cursor-not-allowed text-action-fg"
          >
            <Save className="w-4 h-4" />
            {saving ? t('workflowUi.runs.saving') : t('workflowUi.runs.save')}
          </button>
          <button
            onClick={deleteSelected}
            disabled={!selected || !canDelete}
            title={
              selected && !canDelete
                ? t('workflowUi.runs.inheritedDeleteHelp')
                : undefined
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-danger-fill hover:bg-danger-fill-hover disabled:bg-mist disabled:text-ash disabled:cursor-not-allowed text-danger-fg"
          >
            <Trash2 className="w-4 h-4" /> {t('workflowUi.runs.delete')}
          </button>

          <button
            onClick={cloneSelected}
            disabled={!selected}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-paper border border-hairline hover:bg-mist-soft disabled:bg-mist disabled:border-transparent disabled:cursor-not-allowed text-ink"
          >
            <Copy className="w-4 h-4" /> {t('workflowUi.runs.clone')}
          </button>

          <button
            onClick={loadConfigs}
            disabled={loading || saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-paper border border-hairline hover:bg-mist-soft disabled:bg-mist disabled:border-transparent text-ink"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {t('workflowUi.runs.refresh')}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6">
          {/* Left: list */}
          <div className="bg-paper border border-hairline rounded-xl p-4">
            <h2 className="text-lg font-semibold text-ink mb-4">{t('workflowUi.runs.configurations')}</h2>
            <div className="space-y-2">
              {loading && <div role="status" className="text-sm text-ash">{t('workflowUi.runs.loading')}</div>}
              {!loading && items.length === 0 && (
                <div className="text-sm text-ash">{t('workflowUi.runs.empty')}</div>
              )}
              {items.map(item => (
                <button
                  key={item._id}
                  onClick={() => setSelectedId(item._id)}
                  className={`w-full text-left p-3 rounded-lg border transition ${
                    selectedId === item._id
                      ? 'bg-mist border-ink text-ink'
                      : 'bg-canvas border-hairline text-graphite hover:bg-mist-soft'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-medium truncate">{maskBrand(item.name) || item._id}</div>
                    {item.is_default && (
                      <span className="text-xs px-2 py-0.5 rounded bg-success-soft text-success">
                        {t('workflowUi.runs.default')}
                      </span>
                    )}
                    {item.tenant_id === '__system__' && (
                      <span className="text-xs px-2 py-0.5 rounded bg-mist text-ash">
                        {t('workflowUi.runs.inherited')}
                      </span>
                    )}
                    {item.tenant_id && item.tenant_id !== '__system__' && !item._isNew && (
                      <span className="text-xs px-2 py-0.5 rounded bg-info-soft text-info">
                        {t('workflowUi.runs.override')}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-ash truncate mt-1">{maskBrand(entityShortDescription(item)) || item._id}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Right: detail */}
          <div className="bg-paper border border-hairline rounded-xl p-6">
            {!selected ? (
              <div className="text-ash">{t('workflowUi.runs.selectOrCreate')}</div>
            ) : (
              <div className="space-y-6">
                {isSystemConfig && !isRoot && (
                  <div className="text-xs text-graphite bg-canvas border border-hairline rounded-lg px-3 py-2">
                    {t('workflowUi.runs.inheritedHelp')}
                  </div>
                )}
                {nameLocked && isTenantOverride && (
                  <div className="text-xs text-graphite bg-canvas border border-hairline rounded-lg px-3 py-2">
                    {t('workflowUi.runs.lockedHelp')}
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Field label="ID">
                    <input
                      value={selected._isNew ? '' : selected._id}
                      disabled
                      placeholder={selected._isNew ? t('workflowUi.runs.assignedOnSave') : undefined}
                      className="w-full px-4 py-2.5 bg-paper border border-control-line rounded-lg text-ink disabled:bg-mist-soft disabled:text-ash"
                    />
                  </Field>

                  <Field label={t('workflowUi.runs.name')}>
                    <input
                      value={selected.name}
                      disabled={nameLocked}
                      title={
                        nameLocked
                          ? t('workflowUi.runs.fixedNameHelp')
                          : undefined
                      }
                      onChange={e => updateSelected({ name: e.target.value })}
                      className="w-full px-4 py-2.5 bg-paper border border-control-line rounded-lg text-ink disabled:bg-mist-soft disabled:text-ash"
                    />
                  </Field>
                </div>

                <Field label={t('workflowUi.runs.shortDescription')}>
                  <input
                    maxLength={SHORT_DESCRIPTION_MAX_LEN}
                    value={selected.short_description ?? ''}
                    onChange={(e) => updateSelected({ short_description: e.target.value })}
                    className="w-full px-4 py-2.5 bg-paper border border-control-line rounded-lg text-ink"
                  />
                </Field>

                <Field label={t('workflowUi.runs.longDescription')}>
                  <textarea
                    value={selected.long_description ?? ''}
                    onChange={(e) => updateSelected({ long_description: e.target.value })}
                    placeholder={t('workflowUi.runs.optionalDetails')}
                    rows={4}
                    className="w-full px-4 py-2.5 bg-paper border border-control-line rounded-lg text-ink"
                  />
                </Field>

                <label className="inline-flex items-center gap-2 text-sm text-graphite cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!selected.is_default}
                    onChange={e => updateSelected({ is_default: e.target.checked })}
                    className="rounded"
                  />
                  {t('workflowUi.runs.isDefault')}
                </label>

                <Field label={t('workflowUi.runs.approvalMode')}>
                  <select
                    value={selected.approval_mode || ''}
                    onChange={(e) => updateSelected({ approval_mode: e.target.value })}
                    className="w-full px-4 py-2.5 bg-paper border border-control-line rounded-lg text-ink"
                  >
                    <option value="">{t('workflowUi.runs.approvalInherit')}</option>
                    <option value="auto">{t('workflowUi.runs.approvalAuto')}</option>
                    <option value="human">{t('workflowUi.runs.approvalHuman')}</option>
                  </select>
                  <p className="text-xs text-ash mt-2">
                    {t('workflowUi.runs.approvalHelp')}
                  </p>
                </Field>

                <Field label={t('workflowUi.runs.spendLimitUsd')}>
                  <input
                    type="number"
                    step="any"
                    value={selected.spend_limit_usd ?? ''}
                    onChange={(e) => updateSelected({
                      spend_limit_usd: e.target.value === '' ? null : Number(e.target.value),
                    })}
                    placeholder={t('workflowUi.runs.spendLimitNone')}
                    className="w-full px-4 py-2.5 bg-paper border border-control-line rounded-lg text-ink"
                  />
                  <p className="text-xs text-ash mt-2">
                    {t('workflowUi.runs.spendLimitHelp')}
                  </p>
                </Field>

                <Field label={t('workflowUi.runs.fallbackModel')}>
                  <p className="text-xs text-ash mb-2">
                    {t('workflowUi.runs.fallbackHelp')}
                  </p>
                  <ModelPicker
                    tenantId={modelTenantId}
                    value={selected.models?.agent_default || selected.models?.default || ''}
                    onChange={val => updateSelected({ models: { ...selected.models, default: val, agent_default: val } })}
                  />
                </Field>

                <div>
                  <h3 className="text-lg font-semibold text-ink mb-1">{t('workflowUi.runs.agentConfigs')}</h3>
                  <p className="text-xs text-ash mb-3">
                    {t('workflowUi.runs.agentConfigsHelp')}
                  </p>
                  <AgentConfigsEditor
                    tenantId={modelTenantId}
                    ref={agentConfigsEditorRef}
                    key={selected._id}
                    value={selected.agent_configs || {}}
                    onChange={agent_configs => updateSelected({ agent_configs })}
                    agentSuggestions={agentSuggestions}
                    agentDefaults={agentDefaults}
                    fallbackModel={selected.models?.agent_default || selected.models?.default || ''}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function Field({ label, children }) {
  return (
    <div>
      <label className="block text-sm font-medium text-ash mb-1">{label}</label>
      {children}
    </div>
  )
}
