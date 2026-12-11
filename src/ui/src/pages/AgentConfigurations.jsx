import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { maskBrand } from '../utils/brand'
import { Link } from 'react-router-dom'
import { Plus, Save, Trash2, RefreshCw, ChevronDown, ChevronRight, RotateCcw, ExternalLink, Copy } from 'lucide-react'
import ChipInput from '../components/ChipInput'
import InlineImportJson from '../components/InlineImportJson'
import { apiFetch, readApiError } from '../utils_api'
import useAuth from '../hooks/useAuth'
import usePreselectEntity from '../hooks/usePreselectEntity'
import { SYSTEM_TENANT_ID, buildDelegationTargetSuggestions } from './agentDelegationTargets'
import AgentModelParameters from '../components/AgentModelParameters'
import {
  getAgentResourcePath,
  getAgentStateKey,
  reconcileSavedAgentByKey,
  removeAgentByKey,
  shouldApplyAgentFetch,
  updateAgentFieldByKey,
  updateAgentFieldsByKey,
  updateAgentNameByKey,
} from './agentConfigurationState'
import {
  AGENT_CATEGORY_UNASSIGNED,
  activeAgentCategoryFilter,
  agentCategoryFilterOptions,
  agentCategorySuggestions,
  buildAgentListRows,
  omitUnchangedCategory,
  savedListFields,
} from './agentCategories'
import {
  entityDescriptionsForForm,
  entityDescriptionsForSave,
  entityShortDescription,
  SHORT_DESCRIPTION_MAX_LEN,
} from '../utils/entity_descriptions'
import { useTranslation } from '../localization/useTranslation'
import { useLocaleFormat } from '../localization/useLocaleFormat'
import { adminApiDetail, agentCardName, agentDeletePrompt, agentReloadedNotice, agentUsageText } from '../localization/adminEntityCopy'

const AGENT_CLASSES = ['GenericAgent']
const AGENT_TYPE_LABELS = {
  generic: 'adminUi.agentTypeGeneric',
  requirements_gatherer: 'adminUi.agentTypeGatherer',
  requirements_validator: 'adminUi.agentTypeValidator',
  planner: 'adminUi.agentTypePlanner',
  coding: 'adminUi.agentTypeCoding',
  qa: 'adminUi.agentTypeQa',
  integration: 'adminUi.agentTypeIntegration',
  critic: 'adminUi.agentTypeCritic',
  requirements_finalizer: 'adminUi.agentTypeFinalizer',
  orchestrator: 'adminUi.agentTypeOrchestrator',
}
const AGENT_TYPES = Object.keys(AGENT_TYPE_LABELS)

const agentTypeLabel = (t, type) => Object.hasOwn(AGENT_TYPE_LABELS, type) ? t(AGENT_TYPE_LABELS[type]) : maskBrand(type)

/** MCP public ids use ``server.tool`` (see mcp_tool_ids.parse_mcp_public_tool_id). */
const isMcpPublicToolId = (tid) => {
  const s = String(tid || '').trim()
  const dot = s.indexOf('.')
  return dot > 0 && dot < s.length - 1
}

const mcpToolInCatalog = (tid, catalog) => catalog.has(String(tid || '').trim())

const workflowUsageLabel = (usage) => {
  if (typeof usage === 'string') return usage
  if (!usage || typeof usage !== 'object') return ''
  return String(usage.name || usage.id || '').trim()
}

let _nextKey = 1
const emptyAgent = () => ({
  id: '',
  type: 'generic',
  name: '',
  description: '',
  short_description: '',
  long_description: '',
  category: '',
  agent_class: 'GenericAgent',
  model: 'gpt-5-mini',
  temperature: null,
  system_prompt: '',
  allowed_phases: [],
  allowed_tools: [],
  allowed_mcp_tools: [],
  allowed_delegation_targets: [],
  output_save_key: '',
  use_streaming: null,
  reasoning_effort: '',
  step_limit: null,
  enabled: true,
  _isNew: true,
  _autoId: true,
  _expanded: true,
  _key: `new_${_nextKey++}`,
  _editRevision: 0,
})

// ─────────────────────────────────────────────────────────────────────────────
// AgentConfigurations
// ─────────────────────────────────────────────────────────────────────────────
export default function AgentConfigurations() {
  const t = useTranslation()
  const { formatNumber } = useLocaleFormat()
  const { user: currentUser } = useAuth()
  const isRoot = currentUser?.role === 'root'
  const [agents, setAgents] = useState([])
  const [tools, setTools] = useState([])
  const [mcpTools, setMcpTools] = useState([])
  const [a2aServers, setA2aServers] = useState([])
  const [phases, setPhases] = useState([])
  const [loading, setLoading] = useState(true)
  const [mcpCatalogSet, setMcpCatalogSet] = useState(new Set())
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState({})
  const [expandedIds, setExpandedIds] = useState(new Set())
  const [fetchedCategories, setFetchedCategories] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [collapsedCategories, setCollapsedCategories] = useState(new Set())
  const agentFetchGenerationRef = useRef(0)
  const agentStateGenerationRef = useRef(0)
  const activeAgentWritesRef = useRef(0)

  const fetchAll = useCallback(async () => {
    const requestGeneration = ++agentFetchGenerationRef.current
    const stateGenerationAtStart = agentStateGenerationRef.current
    setLoading(true)
    setError(null)
    try {
      // Модели больше не грузим здесь — каждый ModelPicker делает это сам
      const [agentsRes, toolsRes, mcpToolsRes, wfRes, a2aRes, categoriesRes] = await Promise.all([
        apiFetch('/configurations/agents/'),
        apiFetch('/configurations/tools/'),
        apiFetch('/configurations/mcp-tools/'),
        // Root's default workflow list holds only __root__; phase suggestions need every tenant's.
        apiFetch(isRoot ? '/configurations/workflows/?all_tenants=true' : '/configurations/workflows/'),
        apiFetch('/configurations/a2a/?include_disabled=false'),
        apiFetch('/configurations/agents/categories'),
      ])
      const agentsData = await agentsRes.json()
      const builtinTools = toolsRes.ok ? await toolsRes.json() : []
      const mcpToolDocs = mcpToolsRes.ok ? await mcpToolsRes.json() : []
      const a2aData = a2aRes.ok ? await a2aRes.json() : []
      const categoriesData = categoriesRes.ok ? await categoriesRes.json() : {}
      // Builtin allow-lists store and the runtime matches the wire `name`
      // (tools.yaml slug) — `_id` is opaque storage identity since the
      // UUIDv7 migration. MCP docs below are different: their serializer
      // rewrites `_id` to the public wire id, so id-mapping stays right.
      const builtinIds = [...new Set(
        builtinTools.map(t => t.name || t.id || t._id).filter(Boolean)
      )].sort()
      const mcpIds = mcpToolDocs.map(t => t.id || t._id).filter(Boolean)
      const mcpIdSet = new Set(mcpIds)
      const wfData = await wfRes.json()
      const nextAgents = agentsData.map((a) => {
        const rawTools = a.allowed_tools || []
        const rawMcp = a.allowed_mcp_tools || []
        const legacyMcp = rawMcp.length === 0
          && rawTools.some((tid) => mcpToolInCatalog(tid, mcpIdSet) || isMcpPublicToolId(tid))
        let allowed_tools = legacyMcp
          ? rawTools.filter((tid) => !mcpToolInCatalog(tid, mcpIdSet) && !isMcpPublicToolId(tid))
          : [...rawTools]
        let allowed_mcp_tools = legacyMcp
          ? rawTools.filter((tid) => mcpToolInCatalog(tid, mcpIdSet) || isMcpPublicToolId(tid))
          : [...rawMcp]
        if (!legacyMcp) {
          const strayMcp = allowed_tools.filter((tid) => isMcpPublicToolId(tid))
          if (strayMcp.length) {
            allowed_tools = allowed_tools.filter((tid) => !isMcpPublicToolId(tid))
            allowed_mcp_tools = [...new Set([...allowed_mcp_tools, ...strayMcp])]
          }
        }
        const formAgent = {
          ...a,
          ...entityDescriptionsForForm(a),
          allowed_tools,
          allowed_mcp_tools,
        }
        return {
          ...formAgent,
          ...savedListFields(formAgent),
          _isNew: false,
          _dirty: false,
          _editRevision: 0,
        }
      })

      if (requestGeneration !== agentFetchGenerationRef.current) return
      setAgents(currentAgents => shouldApplyAgentFetch({
        requestGeneration,
        latestRequestGeneration: agentFetchGenerationRef.current,
        stateGenerationAtStart,
        currentStateGeneration: agentStateGenerationRef.current,
        activeWrites: activeAgentWritesRef.current,
      }) ? nextAgents : currentAgents)
      setMcpCatalogSet(mcpIdSet)
      setTools(builtinIds)
      setMcpTools(mcpIds)
      setA2aServers(Array.isArray(a2aData) ? a2aData : [])
      setFetchedCategories(Array.isArray(categoriesData.items) ? categoriesData.items : [])
      // Workflows are fetched here only for phase suggestions; usage comes from agents API.
      const phaseSet = new Set()
      for (const wf of wfData) {
        for (const node of (wf.nodes || [])) {
          if (node.type === 'phase' && node.task_type) phaseSet.add(node.task_type)
          if (node.phase_label) phaseSet.add(node.phase_label)
        }
      }
      setPhases([...phaseSet].sort())
    } catch (err) {
      if (requestGeneration === agentFetchGenerationRef.current) {
        setError(err.message)
      }
    } finally {
      if (requestGeneration === agentFetchGenerationRef.current) {
        setLoading(false)
      }
    }
  }, [isRoot])

  useEffect(() => { fetchAll() }, [fetchAll, currentUser?.tenant_id, currentUser?.role])

  const categoryFilterOptions = useMemo(() => agentCategoryFilterOptions(agents), [agents])
  const activeCategoryFilter = activeAgentCategoryFilter(categoryFilterOptions, categoryFilter)
  // A filter whose category vanished must be dropped, not just hidden: kept, it would
  // re-engage on its own the moment an agent is saved under that category again.
  if (categoryFilter !== activeCategoryFilter) setCategoryFilter('')
  const categorySuggestions = useMemo(
    () => agentCategorySuggestions(agents, fetchedCategories),
    [agents, fetchedCategories],
  )
  const listRows = useMemo(
    () => buildAgentListRows(agents, {
      search: searchQuery,
      category: activeCategoryFilter,
      collapsed: collapsedCategories,
    }),
    [agents, searchQuery, activeCategoryFilter, collapsedCategories],
  )

  const toggleCategoryCollapsed = (key) => {
    setCollapsedCategories(prev => {
      const next = new Set(prev)
      next.has(key) ? next.delete(key) : next.add(key)
      return next
    })
  }

  const toggleExpand = (id) => {
    setExpandedIds(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  // Deep link from the Events-tab cog (?agent=<name>): expand and scroll to it.
  const [wantedAgent, highlightedAgent] = usePreselectEntity('agent', !loading && agents.length > 0)
  const preselectedRef = useRef('')
  useEffect(() => {
    // Expand once per deep-link target; agents change identity on every edit, and
    // re-expanding after the user collapsed it would fight them.
    if (loading || !wantedAgent || preselectedRef.current === wantedAgent) return
    const hit = agents.find(a => a.name === wantedAgent || a.id === wantedAgent || a.display_name === wantedAgent)
    if (hit && !hit._isNew) {
      preselectedRef.current = wantedAgent
      setExpandedIds(prev => (prev.has(hit.id) ? prev : new Set(prev).add(hit.id)))
    }
  }, [loading, wantedAgent, agents])

  const updateField = useCallback((agentKey, field, value) => {
    agentStateGenerationRef.current += 1
    setAgents(prev => updateAgentFieldByKey(prev, agentKey, field, value))
  }, [])

  const updateFields = useCallback((agentKey, fields) => {
    agentStateGenerationRef.current += 1
    setAgents(prev => updateAgentFieldsByKey(prev, agentKey, fields))
  }, [])

  const updateName = useCallback((agentKey, name) => {
    agentStateGenerationRef.current += 1
    setAgents(prev => updateAgentNameByKey(prev, agentKey, name, AGENT_TYPES))
  }, [])

  const addAgent = () => {
    const a = emptyAgent()
    agentStateGenerationRef.current += 1
    setAgents(prev => [a, ...prev])
    setExpandedIds(prev => new Set(prev).add(''))
  }

  const saveAgent = async (agentKey) => {
    const agent = agents.find((candidate) => getAgentStateKey(candidate) === agentKey)
    if (!agent) return

    activeAgentWritesRef.current += 1
    agentStateGenerationRef.current += 1
    setSaving(prev => ({ ...prev, [agentKey]: true }))
    try {
      const body = omitUnchangedCategory({
        ...agent,
        ...entityDescriptionsForSave(agent),
        allowed_tools: [...(agent.allowed_tools || [])],
        allowed_mcp_tools: [...(agent.allowed_mcp_tools || [])],
      }, agent)
      delete body._isNew
      delete body._dirty
      delete body._expanded
      delete body._key
      delete body._editRevision
      delete body._autoId
      delete body._savedCategory
      delete body._savedSearchValues
      delete body.workflow_usage
      delete body.workflow_usage_count

      // Clean up empty optional fields
      if (!body.output_save_key) delete body.output_save_key
      if (body.step_limit === null || body.step_limit === '') delete body.step_limit
      if (body.use_streaming === null) delete body.use_streaming

      let res
      if (agent._isNew) {
        res = await apiFetch('/configurations/agents/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
      } else {
        // PUT — send only changed fields (exclude id, type which are immutable)
        const { id: _id, type: _type, ...updateBody } = body
        res = await apiFetch(getAgentResourcePath(agent, { isRoot }), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updateBody),
        })
      }

      if (!res.ok) {
        throw await readApiError(res)
      }

      const saved = await res.json()
      const formSaved = { ...saved, ...entityDescriptionsForForm(saved) }
      const normalizedSaved = { ...formSaved, ...savedListFields(formSaved) }
      setAgents(prev => reconcileSavedAgentByKey(
        prev,
        agentKey,
        agent,
        normalizedSaved,
      ))

      // Auto hot-reload so in-memory agent pool stays in sync with DB
      if (!agent._isNew) {
        try {
          await apiFetch(
            getAgentResourcePath(saved, { isRoot, reload: true }),
            { method: 'POST' },
          )
        } catch (_) { /* reload is best-effort */ }
      }
    } catch (err) {
      alert(t('adminUi.saveFailed', { value1: adminApiDetail(t, err) }))
    } finally {
      activeAgentWritesRef.current -= 1
      agentStateGenerationRef.current += 1
      setSaving(prev => ({ ...prev, [agentKey]: false }))
    }
  }

  const deleteAgent = async (agentKey) => {
    const agent = agents.find((candidate) => getAgentStateKey(candidate) === agentKey)
    if (!agent) return

    if (agent._isNew) {
      agentStateGenerationRef.current += 1
      setAgents(prev => removeAgentByKey(prev, agentKey))
      return
    }
    const usedIn = (agent.workflow_usage || []).map(workflowUsageLabel).filter(Boolean)
    if (!confirm(agentDeletePrompt(t, agent, usedIn))) return
    const deleteStatusKey = `delete:${agentKey}`
    activeAgentWritesRef.current += 1
    agentStateGenerationRef.current += 1
    setSaving(prev => ({ ...prev, [deleteStatusKey]: true }))
    try {
      const res = await apiFetch(
        getAgentResourcePath(agent, { isRoot }),
        { method: 'DELETE' },
      )
      if (!res.ok && res.status !== 204) {
        throw await readApiError(res)
      }
      setAgents(prev => removeAgentByKey(prev, agentKey))
    } catch (err) {
      alert(t('adminUi.deleteFailed', { value1: adminApiDetail(t, err) }))
    } finally {
      activeAgentWritesRef.current -= 1
      agentStateGenerationRef.current += 1
      setSaving(prev => ({ ...prev, [deleteStatusKey]: false }))
    }
  }

  const reloadAgent = async (agentKey) => {
    const agent = agents.find((candidate) => getAgentStateKey(candidate) === agentKey)
    if (!agent) return
    if (agent._isNew) return
    const reloadStatusKey = `reload:${agentKey}`
    setSaving(prev => ({ ...prev, [reloadStatusKey]: true }))
    try {
      const res = await apiFetch(
        getAgentResourcePath(agent, { isRoot, reload: true }),
        { method: 'POST' },
      )
      if (!res.ok) {
        throw await readApiError(res)
      }
      const data = await res.json()
      alert(agentReloadedNotice(t, agent, data.replaced))
    } catch (err) {
      alert(t('adminUi.reloadFailed', { value1: adminApiDetail(t, err) }))
    } finally {
      setSaving(prev => ({ ...prev, [reloadStatusKey]: false }))
    }
  }

  const cloneAgent = (agentKey) => {
    agentStateGenerationRef.current += 1
    setAgents(prev => {
      const agent = prev.find(candidate => getAgentStateKey(candidate) === agentKey)
      if (!agent) return prev

      const suffix = Date.now().toString(36).slice(-4)
      const baseId = (agent.id || 'agent').slice(0, 54)
      const displayName = `Copy of ${agent.display_name || agent.name}`
      const clone = {
        ...agent,
        id: `${baseId}_copy_${suffix}`,
        name: displayName,
        display_name: displayName,
        _isNew: true,
        _autoId: false,
        _dirty: true,
        _key: `new_${_nextKey++}`,
        _editRevision: 0,
      }
      delete clone.dangling_references
      return [clone, ...prev]
    })
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">

      <main className="max-w-5xl mx-auto px-4 py-6">
        {/* Toolbar */}
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-xl font-bold">{t('adminUi.agents')}</h1>
          <div className="flex gap-2">
            <button onClick={fetchAll} className="px-3 py-1.5 text-xs bg-paper border border-hairline hover:bg-mist-soft rounded flex items-center gap-1">
              <RefreshCw className="w-3.5 h-3.5" /> {t('adminUi.refresh')}
            </button>
            <InlineImportJson kind="agents" onImported={fetchAll} />
            <button onClick={addAgent} className="px-3 py-1.5 text-xs bg-action text-action-fg hover:bg-action-hover rounded flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /> {t('adminUi.newAgent')}
            </button>
          </div>
        </div>

        {agents.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={t('adminUi.searchAgents')}
              className="flex-1 min-w-[12rem] bg-paper border border-control-line rounded px-2 py-1.5 text-sm"
            />
            <select
              value={activeCategoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              className="bg-paper border border-control-line rounded px-2 py-1.5 text-sm"
            >
              <option value="">{t('adminUi.allCategories')}</option>
              {categoryFilterOptions.map(o => <option key={o.value} value={o.value}>{o.value === AGENT_CATEGORY_UNASSIGNED ? t('adminUi.uncategorized') : o.label}</option>)}
            </select>
          </div>
        )}

        {error && <div className="bg-danger-soft border border-danger-line text-danger px-4 py-2 rounded mb-4 text-sm">{maskBrand(error)}</div>}
        {loading && <div className="text-ash text-sm">{t('adminUi.loading')}</div>}

        {/* Agent cards */}
        <div className="space-y-3">
          {listRows.map((row) => {
            if (row.kind === 'group') {
              return (
                <button
                  key={`group:${row.key}`}
                  onClick={() => toggleCategoryCollapsed(row.key)}
                  className="w-full flex items-center gap-2 pt-2 text-left text-sm font-semibold text-graphite hover:text-ink"
                >
                  {row.collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  {row.key === AGENT_CATEGORY_UNASSIGNED ? t('adminUi.uncategorized') : row.label}
                  <span className="text-xs font-normal text-ash">{formatNumber(row.count)}</span>
                </button>
              )
            }
            const { agent } = row
            const agentStateKey = getAgentStateKey(agent)
            const savePending = Boolean(saving[agentStateKey])
            const deletePending = Boolean(saving[`delete:${agentStateKey}`])
            const reloadPending = Boolean(saving[`reload:${agentStateKey}`])
            const operationPending = savePending || deletePending || reloadPending
            const isExpanded = agent._isNew || expandedIds.has(agent.id)
            const fallbackTenantId = agent._isNew
              ? (currentUser?.role === 'root' ? SYSTEM_TENANT_ID : currentUser?.tenant_id)
              : null
            const delegationTargetSuggestions = buildDelegationTargetSuggestions(agent, agents, {
              fallbackTenantId,
              a2aServers,
            })
            const workflowUsageNames = (agent.workflow_usage || []).map(workflowUsageLabel).filter(Boolean)
            const workflowUsageCount = typeof agent.workflow_usage_count === 'number'
              ? agent.workflow_usage_count
              : workflowUsageNames.length
            return (
              <div
                key={agentStateKey}
                data-preselect={agent.name || undefined}
                className={`bg-paper border rounded-lg overflow-hidden ${highlightedAgent && agent.name === highlightedAgent ? 'border-info-line ring-2 ring-ink/60' : 'border-hairline'}`}
              >
                {/* Card header */}
                <button
                  onClick={() => !agent._isNew && toggleExpand(agent.id)}
                  className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-mist-soft"
                >
                  <div className="flex items-center gap-3">
                    {isExpanded ? <ChevronDown className="w-4 h-4 text-ash" /> : <ChevronRight className="w-4 h-4 text-ash" />}
                    <span className="font-medium">{agentCardName(t, agent)}</span>
                    {entityShortDescription(agent) && (
                      <span className="text-xs text-ash truncate max-w-xs">{maskBrand(entityShortDescription(agent))}</span>
                    )}
                    <span className="text-xs text-ash">{agentTypeLabel(t, agent.type)}</span>
                    {agent._dirty && <span className="text-xs text-warning">{t('adminUi.unsaved')}</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    {workflowUsageCount > 0 && (
                      <span className="text-xs px-1.5 py-0.5 rounded bg-mist text-ash" title={agentUsageText(t, workflowUsageNames)}>
                        {t('adminUi.workflowCount', { count: workflowUsageCount })}
                      </span>
                    )}
                    <span className={`text-xs px-2 py-0.5 rounded ${agent.enabled ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
                      {agent.enabled ? t('adminUi.enabledState') : t('adminUi.disabledState')}
                    </span>
                    <span className="text-xs text-ash">{agent.agent_class}</span>
                  </div>
                </button>

                {/* Expanded form */}
                {isExpanded && (
                  <div className="px-4 pb-4 border-t border-hairline pt-3">
                    {/* Name (first field, full width for new agents) */}
                    {agent._isNew && (
                      <div className="mb-3">
                        <Field label={t('adminUi.a2AConfigurations.name')}>
                          <input
                            type="text" value={agent.display_name || agent.name}
                            onChange={e => updateName(agentStateKey, e.target.value)}
                            placeholder={t('adminUi.eGChatAgent')}
                            className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm"
                            autoFocus
                          />
                        </Field>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <Field label={t('adminUi.identifier')} disabled={!agent._isNew}>
                        <input
                          type="text" value={agent.id} disabled={!agent._isNew}
                          onChange={e => updateField(agentStateKey, 'id', e.target.value)}
                          placeholder={t('adminUi.autoFilledFromName')}
                          className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm disabled:bg-mist-soft disabled:text-ash"
                        />
                      </Field>

                      {/* Type (role category for auction matching) — always editable */}
                      <Field label={t('adminUi.typeRole')}>
                        <select
                          value={agent.type}
                          onChange={e => updateField(agentStateKey, 'type', e.target.value)}
                          className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm"
                        >
                          <option value="">{t('adminUi.selectRole')}</option>
                          {AGENT_TYPES.map(type => <option key={type} value={type}>{agentTypeLabel(t, type)}</option>)}
                        </select>
                        <span className="text-xs text-ash mt-1 block">{t('adminUi.auctionEligibilityAgentsBidOnTasksMatching')}</span>
                      </Field>

                      <Field label={t('adminUi.category')}>
                        <input
                          type="text" value={agent.category || ''}
                          onChange={e => updateField(agentStateKey, 'category', e.target.value)}
                          list="agent-category-suggestions"
                          maxLength={64}
                          placeholder={t('adminUi.noCategory')}
                          className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm"
                        />
                        <span className="text-xs text-ash mt-1 block">{t('adminUi.groupsTheAgentListOnlyWorkflowsAnd')}</span>
                      </Field>

                      {/* Name (inline for existing agents) */}
                      {!agent._isNew && (
                        <Field label={t('adminUi.a2AConfigurations.name')}>
                          <input
                            type="text" value={agent.display_name || agent.name}
                            onChange={e => updateField(agentStateKey, 'display_name', e.target.value)}
                            className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm"
                          />
                        </Field>
                      )}

                      {/* Agent Class */}
                      <Field label={t('adminUi.agentClass')}>
                        <select
                          value={agent.agent_class}
                          onChange={e => updateField(agentStateKey, 'agent_class', e.target.value)}
                          className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm"
                        >
                          {AGENT_CLASSES.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </Field>

                      {/* Model — заменяем <select> на ModelPicker с поиском */}
                      <AgentModelParameters
                        tenantId={currentUser?.role === 'root' ? (agent.tenant_id || SYSTEM_TENANT_ID) : undefined}
                        agent={agent}
                        agentKey={agentStateKey}
                        onChange={updateField}
                        onChangeMany={updateFields}
                      />

                      {/* Step Limit */}
                      <Field label={t('adminUi.stepLimit')}>
                        <input
                          type="number" min="1" max="100"
                          value={agent.step_limit ?? ''}
                          onChange={e => updateField(agentStateKey, 'step_limit', e.target.value ? parseInt(e.target.value) : null)}
                          placeholder={t('adminUi.unlimited')}
                          className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm"
                        />
                      </Field>

                      {/* Enabled */}
                      <Field label={t('adminUi.enabled')}>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox" checked={agent.enabled}
                            onChange={e => updateField(agentStateKey, 'enabled', e.target.checked)}
                            className="accent-ink"
                          />
                          <span className="text-sm">{agent.enabled ? t('adminUi.yes') : t('adminUi.no')}</span>
                        </label>
                      </Field>

                      {/* Output Save Key */}
                      <Field label={t('adminUi.outputSaveKey')}>
                        <input
                          type="text" value={agent.output_save_key || ''}
                          onChange={e => updateField(agentStateKey, 'output_save_key', e.target.value || null)}
                          placeholder={t('adminUi.optionalField')}
                          className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm"
                        />
                      </Field>
                    </div>

                    {/* Descriptions */}
                    <div className="mt-3 grid grid-cols-1 gap-3">
                      <Field label={t('adminUi.shortDescription')}>
                        <input
                          type="text"
                          maxLength={SHORT_DESCRIPTION_MAX_LEN}
                          value={agent.short_description ?? ''}
                          onChange={e => updateField(agentStateKey, 'short_description', e.target.value)}
                          placeholder={t('adminUi.cardListText')}
                          className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm"
                        />
                      </Field>
                      <Field label={t('adminUi.longDescription')}>
                        <textarea
                          value={agent.long_description ?? ''}
                          onChange={e => updateField(agentStateKey, 'long_description', e.target.value)}
                          placeholder={t('adminUi.detailedDescription')}
                          rows={3}
                          className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm resize-y"
                        />
                      </Field>
                    </div>

                    {/* System Prompt */}
                    <div className="mt-3">
                      <Field label={t('adminUi.systemPrompt')}>
                        <textarea
                          value={agent.system_prompt}
                          onChange={e => updateField(agentStateKey, 'system_prompt', e.target.value)}
                          rows={5}
                          className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm font-mono resize-y"
                        />
                      </Field>
                    </div>

                    {/* Allowed Phases */}
                    <div className="mt-3">
                      <Field label={t('adminUi.allowedPhases')}>
                        <ChipInput
                          values={agent.allowed_phases || []}
                          onChange={v => updateField(agentStateKey, 'allowed_phases', v)}
                          suggestions={phases}
                          placeholder={t('adminUi.typePhaseNameAndPressEnter')}
                        />
                        <Link
                          to="/workflow-builder"
                          target="_blank"
                          className="inline-flex items-center gap-1 mt-1.5 text-xs text-info hover:text-info/80 transition-colors"
                        >
                          <ExternalLink className="w-3 h-3" />
                          {t('adminUi.manageWorkflows')}
                        </Link>
                      </Field>
                    </div>

                    {/* Allowed Tools (built-in) */}
                    <div className="mt-3">
                      <Field label={t('adminUi.allowedTools')}>
                        <ChipInput
                          values={agent.allowed_tools || []}
                          onChange={v => updateField(agentStateKey, 'allowed_tools', v)}
                          suggestions={tools}
                          placeholder={t('adminUi.builtInToolsCreateReadGrep')}
                        />
                        <Link
                          to="/configurations/tools"
                          target="_blank"
                          className="inline-flex items-center gap-1 mt-1.5 text-xs text-info hover:text-info/80 transition-colors"
                        >
                          <ExternalLink className="w-3 h-3" />
                          {t('adminUi.manageTools')}
                        </Link>
                      </Field>
                    </div>

                    {/* Allowed MCP Tools */}
                    <div className="mt-3">
                      <Field label={t('adminUi.allowedMcpTools')}>
                        <ChipInput
                          values={agent.allowed_mcp_tools || []}
                          onChange={v => updateField(agentStateKey, 'allowed_mcp_tools', v)}
                          suggestions={mcpTools}
                          placeholder={t('adminUi.mcpToolIdsServerToolName')}
                          chipClassName={(val) => {
                            const dangling = new Set(agent.dangling_references || [])
                            if (dangling.has(val)) {
                              return 'bg-warning-soft border-warning-line text-warning'
                            }
                            return isMcpPublicToolId(val)
                              ? 'bg-violet-soft border-violet-line text-violet'
                              : undefined
                          }}
                        />
                        <p className="mt-1 text-xs text-ash">
                          {t('adminUi.amberChipsAreDanglingReferencesFromThe')}
                        </p>
                        <Link
                          to="/configurations/mcp-tools"
                          target="_blank"
                          className="inline-flex items-center gap-1 mt-1.5 text-xs text-violet hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          {t('adminUi.manageMcpTools')}
                        </Link>
                      </Field>
                    </div>

                    {/* Allowed Delegation Targets */}
                    <div className="mt-3">
                      <Field label={t('adminUi.allowedDelegationTargets')}>
                        <ChipInput
                          values={agent.allowed_delegation_targets || []}
                          onChange={v => updateField(agentStateKey, 'allowed_delegation_targets', v)}
                          suggestions={delegationTargetSuggestions}
                          placeholder={t('adminUi.typeTargetAgentIdOrForSame')}
                        />
                        <p className="mt-1 text-xs text-ash">
                          {t('adminUi.usedOnlyWhenAllowedToolsIncludesDelegate')}
                        </p>
                      </Field>
                    </div>

                    {/* Workflow usage info */}
                    {!agent._isNew && workflowUsageCount > 0 && (
                      <div className="mt-3 p-2.5 bg-mist-soft border border-hairline rounded">
                        <span className="text-xs text-ash">{t('adminUi.usedInWorkflows')} </span>
                        {workflowUsageNames.map((wfName, i) => (
                          <span key={wfName}>
                            {i > 0 && <span className="text-ash">, </span>}
                            <span className="text-xs text-info">{maskBrand(wfName)}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Actions */}
                    <div className="mt-4 flex items-center gap-2 border-t border-hairline pt-3">
                      <button
                        onClick={() => saveAgent(agentStateKey)}
                        disabled={operationPending}
                        className="px-3 py-1.5 text-xs bg-action text-action-fg hover:bg-action-hover rounded flex items-center gap-1 disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {savePending ? t('adminUi.saving') : agent._isNew ? t('adminUi.create') : t('adminUi.save')}
                      </button>
                      {!agent._isNew && (
                        <button
                          onClick={() => reloadAgent(agentStateKey)}
                          disabled={operationPending}
                          className="px-3 py-1.5 text-xs bg-paper border border-hairline hover:bg-mist rounded flex items-center gap-1 disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {reloadPending ? t('adminUi.reloading') : t('adminUi.hotReload')}
                        </button>
                      )}
                      <button
                        onClick={() => cloneAgent(agentStateKey)}
                        disabled={operationPending}
                        className="px-3 py-1.5 text-xs bg-paper border border-hairline hover:bg-mist rounded flex items-center gap-1 disabled:opacity-50"
                      >
                        <Copy className="w-3.5 h-3.5" /> {t('adminUi.clone')}
                      </button>
                      <button
                        onClick={() => deleteAgent(agentStateKey)}
                        disabled={operationPending}
                        className="px-3 py-1.5 text-xs bg-danger-fill text-danger-fg hover:bg-danger-fill-hover rounded flex items-center gap-1 ml-auto disabled:bg-mist disabled:text-ash"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {deletePending ? t('adminUi.deleting') : t('adminUi.delete')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <datalist id="agent-category-suggestions">
          {categorySuggestions.map(c => <option key={c} value={c} />)}
        </datalist>

        {!loading && agents.length === 0 && (
          <div className="text-center text-ash py-12">
            {t('adminUi.noAgentsConfiguredClick')} <strong>{t('adminUi.addAgentAction')}</strong> {t('adminUi.toCreateOne')}
          </div>
        )}
        {!loading && agents.length > 0 && listRows.length === 0 && (
          <div className="text-center text-ash py-12">{t('adminUi.noAgentsMatchTheSearchOrCategory')}</div>
        )}
      </main>
    </div>
  )
}

function Field({ label, disabled, children }) {
  return (
    <div className={`block ${disabled ? 'opacity-60' : ''}`}>
      <span className="text-xs text-ash mb-1 block">{label}</span>
      {children}
    </div>
  )
}
