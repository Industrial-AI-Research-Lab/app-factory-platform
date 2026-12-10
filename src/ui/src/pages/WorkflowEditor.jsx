import { useFlowLabels } from '../localization/useFlowLabels'
import { useTranslation } from '../localization/useTranslation'
import { useLocaleFormat } from '../localization/useLocaleFormat'
import { useErrorMessage } from '../localization/useErrorMessage'
import { apiRepairDetail } from '../localization/apiError'
import { useState, useEffect, useCallback, useRef, useMemo, useReducer } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Editor from '../localization/LocalizedCodeEditor'
import { ReactFlow,
  MiniMap,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  addEdge,
  MarkerType,
} from '@xyflow/react'
import '../theme/reactFlow.css'
import { paletteCss } from '../theme/palette'

import { NODE_PALETTE, reactFlowNodeTypes } from '../components/workflow/nodeTypes'
import ConditionalEdge from '../components/workflow/ConditionalEdge'
import NodeConfigPanel from '../components/workflow/NodeConfigPanel'
import WorkflowPicker from '../components/workflow/WorkflowPicker'
import WorkflowTenantPicker from '../components/workflow/WorkflowTenantPicker'
import ChipInput from '../components/ChipInput'
import ConfirmDialog from '../components/ConfirmDialog'
import { LoadingState } from '../components/ui'
import useAuth from '../hooks/useAuth'

import {
  apiToReactFlow,
  dropEmptyMapTextFields,
  applyNodeFormPatch,
  createNewNode,
  createEmptyWorkflow,
  FULL_CONTEXT_READS_TOKEN,
  READ_KEY_SUGGESTIONS,
  SYSTEM_BASE_READ_KEYS,
  WORKFLOW_DEFAULT_READS_TOKEN,
  normalizeContractKeyList,
  withoutKeys,
  mergeContractKeys,
  sanitizeWorkflowPrompts,
  getWorkflowPromptIssues,
  WORKFLOW_PROMPT_NAME_MAX_LEN,
  WORKFLOW_PROMPT_TEXT_MAX_LEN,
} from '../utils/workflow_serializer'
import { getWorkflowValidationErrors } from '../utils/workflow_validation'
import { apiFetch, createApiError, readApiError } from '../utils_api'
import { notify, notifyClear } from '../utils_notify'
import { workflowProjectsHref } from '../utils/projectListQuery'
import useWorkflowProjectCounts from '../hooks/useWorkflowProjectCounts'
import WorkflowProjectsLink from '../components/workflow/WorkflowProjectsLink'
import {
  parseWorkflowBuilderMode,
  workflowBuilderSearchParams,
} from '../utils/workflowBuilderUrl'
import { maskBrand } from '../utils/brand'
import { workflowAuthorshipLine } from '../utils/workflowAuthorship'
import {
  findDuplicateDisplayName,
  scopeIncludesTenant,
  scopeSpansOtherTenants,
  scopeWithTenant,
  tenantPickerOptions,
  workflowScopeQuery,
} from '../utils/workflowTenantScope'
import {
  entityDescriptionsForForm,
  entityDescriptionsForSave,
  SHORT_DESCRIPTION_MAX_LEN,
} from '../utils/entity_descriptions'
import {
  readLongDescOpenPreferred,
  readPanelWidth,
  readPromptsOpenPreferred,
  writeLongDescOpenPreferred,
  writePanelWidth,
  writePromptsOpenPreferred,
} from '../utils/workflowBuilderLayout'

import {
  Save,
  CheckCircle,
  AlertTriangle,
  Plus,
  Trash2,
  Copy,
  RefreshCw,
  GripVertical,
  ChevronDown,
} from 'lucide-react'

const nodeTypes = reactFlowNodeTypes()

const edgeTypes = {
  conditionalEdge: ConditionalEdge,
}

const defaultEdgeOptions = { markerEnd: { type: MarkerType.ArrowClosed } }
const workflowNodeColors = {
  start: 'node-start',
  end: 'node-end',
  phase: 'node-phase',
  approval_gate: 'node-approval',
  execution: 'node-execution',
  a2a_agent: 'node-a2a',
  deploy: 'node-deploy',
  tool: 'node-tool',
  map: 'node-map',
  validator: 'node-validator',
}
const minimapNodeColor = node => paletteCss[workflowNodeColors[node.data?.nodeType]] || paletteCss.ash

function hasField(obj, field) {
  return Object.prototype.hasOwnProperty.call(obj || {}, field) && obj[field] != null
}

function getWorkflowDefaultMode(defaultReads) {
  if (defaultReads == null) return 'legacy'
  const reads = normalizeContractKeyList(defaultReads)
  if (reads.length === 0) return 'none'
  if (reads.length === 1 && reads[0] === FULL_CONTEXT_READS_TOKEN) return 'full'
  if (SYSTEM_BASE_READ_KEYS.every(key => reads.includes(key))) return 'system_base'
  return 'custom'
}

function normalizeNodeReadsForWorkflowDefaultMode(node, mode) {
  if (!['legacy', 'full', 'none'].includes(mode)) return node

  const reads = normalizeContractKeyList(node?.data?.reads)
  if (!reads.includes(WORKFLOW_DEFAULT_READS_TOKEN)) return node

  const extraReads = reads.filter(
    key => key !== WORKFLOW_DEFAULT_READS_TOKEN && key !== FULL_CONTEXT_READS_TOKEN
  )
  const data = { ...node.data }

  if (mode === 'legacy') {
    delete data.reads
  } else if (mode === 'full') {
    data.reads = [FULL_CONTEXT_READS_TOKEN]
  } else {
    data.reads = extraReads
  }

  return { ...node, data }
}

function normalizeNodesForWorkflowDefaultMode(nodes, mode) {
  return nodes.map((node) => normalizeNodeReadsForWorkflowDefaultMode(node, mode))
}

// Re-encode RF edges to wire format. Edges have no unknown fields, so this is
// always safe to derive from React Flow state at save/validate/JSON-display time.
function rfEdgesToWire(rfEdges) {
  return rfEdges.map(e => {
    const r = { from: e.source, to: e.target }
    const c = e.data?.condition
    if (c && c !== 'default') r.condition = c
    return r
  })
}

// Apply a2a-specific cleanup (drop empty rows, fill default key) before sending
// to the backend. For all other node types this is a no-op.
function cleanA2aNodes(wireNodes) {
  return wireNodes.map(n => {
    if (n.type !== 'a2a_agent') return n
    const result = { ...n }
    if (Array.isArray(result.reads)) {
      result.reads = result.reads
        .filter(r => String(r.key || '').trim() || String(r.context_key || '').trim() || r.value != null)
        .map(r => (!String(r.key || '').trim() && String(r.context_key || '').trim())
          ? { ...r, key: r.context_key }
          : r)
    }
    if (Array.isArray(result.writes)) {
      result.writes = result.writes
        .filter(w => String(w.artifact_name || '').trim() || String(w.context_key || '').trim())
        .map(w => (!String(w.context_key || '').trim() && String(w.artifact_name || '').trim())
          ? { ...w, context_key: w.artifact_name }
          : w)
    }
    return result
  })
}

function _registerMonacoSchema(monaco, workflowNodeSchema) {
  monaco.languages.json.jsonDefaults.setDiagnosticsOptions({
    validate: true,
    allowComments: false,
    schemas: [{
      uri: 'workflow-schema',
      fileMatch: ['internal://workflow-editor/main'],
      schema: {
        type: 'object',
        required: ['nodes', 'edges'],
        properties: {
          nodes: { type: 'array', items: workflowNodeSchema },
          edges: {
            type: 'array',
            items: {
              type: 'object',
              required: ['from', 'to'],
              properties: {
                from: { type: 'string' },
                to: { type: 'string' },
                condition: { type: 'string', enum: ['approved', 'rejected'] },
              },
            },
          },
        },
      },
    }],
  })
}

export default function WorkflowEditor() {
  const t = useTranslation()
  const { formatDate } = useLocaleFormat()
  const errorMessage = useErrorMessage()
  const flowLabels = useFlowLabels()
  const { user } = useAuth()
  const isRoot = user?.role === 'root'
  const ownTenantId = user?.tenant_id || ''
  const [searchParams, setSearchParams] = useSearchParams()
  const [tenantScope, setTenantScope] = useState(() => ({
    all: false,
    tenants: ownTenantId ? [ownTenantId] : [],
  }))
  const [tenantOptions, setTenantOptions] = useState([])
  const [cloneTarget, setCloneTarget] = useState(null)

  // Workflow list + selection
  const [workflows, setWorkflows] = useState([])
  const [selectedWorkflowId, setSelectedWorkflowId] = useState(null)
  const [selectedWorkflowTenant, setSelectedWorkflowTenant] = useState(null)
  const navigate = useNavigate()
  const [projectCountsKey, setProjectCountsKey] = useState(0)
  const projectCounts = useWorkflowProjectCounts(selectedWorkflowId, projectCountsKey)
  const [workflowMeta, setWorkflowMeta] = useState({
    name: '',
    description: '',
    short_description: '',
    long_description: '',
    prompts: [],
  })
  const [workflowDefaultModeOverride, setWorkflowDefaultModeOverride] = useState(null)

  // React Flow state
  const [nodes, setNodes, onNodesChange] = useNodesState([])
  const [edges, setEdges, onEdgesChange] = useEdgesState([])
  const [selectedNode, setSelectedNode] = useState(null)
  const [showConfigPanel, setShowConfigPanel] = useState(false)

  // Agents + A2A servers (for config panel dropdowns)
  const [agents, setAgents] = useState([])
  const [a2aServers, setA2aServers] = useState([])

  // UI state
  const [saving, setSaving] = useState(false)
  const [validating, setValidating] = useState(false)
  const [validationResult, setValidationResult] = useState(null)
  // Never reset, unlike dirty: the tenant-pick close compares it with its value at the click to spot edits made since.
  const [{ dirty, edits }, setDirty] = useReducer(
    (state, edited) => ({ dirty: edited, edits: edited ? state.edits + 1 : state.edits }),
    { dirty: false, edits: 0 },
  )
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const [editorMode, setEditorMode] = useState('visual')
  const [wireDocNodes, setWireDocNodes] = useState([])
  const [workflowJson, setWorkflowJson] = useState('')
  const [jsonError, setJsonError] = useState(null)
  const [configJsonError, setConfigJsonError] = useState(null)
  const [promptsOpenPreferred, setPromptsOpenPreferred] = useState(readPromptsOpenPreferred)
  const [longDescOpenPreferred, setLongDescOpenPreferred] = useState(readLongDescOpenPreferred)
  const [panelWidth, setPanelWidth] = useState(readPanelWidth)

  const reactFlowWrapper = useRef(null)
  const reactFlowInstance = useRef(null)
  const monacoRef = useRef(null)
  const tenantScopeRequest = useRef(0)
  const openWorkflowNow = useRef(null)
  openWorkflowNow.current = { id: selectedWorkflowId, name: workflowMeta.name, dirty, edits }
  const [nodeSchema, setNodeSchema] = useState(null)

  const promptIssues = useMemo(
    () => getWorkflowPromptIssues(workflowMeta.prompts, t),
    [workflowMeta.prompts, t],
  )
  const promptsExpanded = promptsOpenPreferred || promptIssues.length > 0

  const clientValidationErrors = useMemo(() => {
    const base = getWorkflowValidationErrors(nodes, workflowMeta.default_reads, undefined, t)
    const withPrompts = [...base, ...promptIssues]
    return configJsonError ? [...withPrompts, configJsonError] : withPrompts
  }, [nodes, workflowMeta.default_reads, promptIssues, configJsonError, t])

  const togglePromptsOpen = useCallback(() => {
    setPromptsOpenPreferred(prev => {
      if (promptIssues.length > 0) return prev
      const next = !prev
      writePromptsOpenPreferred(next)
      return next
    })
  }, [promptIssues.length])

  const toggleLongDescOpen = useCallback(() => {
    setLongDescOpenPreferred(prev => {
      const next = !prev
      writeLongDescOpenPreferred(next)
      return next
    })
  }, [])

  const handlePanelWidthChange = useCallback((width) => {
    setPanelWidth(width)
    writePanelWidth(width)
  }, [])

  // ─── Data Fetching ───────────────────────────────────────

  useEffect(() => {
    apiFetch('/openapi.json')
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        const schema = data?.components?.schemas?.WorkflowNode
        if (schema) setNodeSchema(schema)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!monacoRef.current || !nodeSchema) return
    _registerMonacoSchema(monacoRef.current, nodeSchema)
  }, [nodeSchema])

  const fetchWorkflows = useCallback(async (scope = tenantScope) => {
    try {
      const query = isRoot ? workflowScopeQuery(scope) : ''
      const res = await apiFetch(`/configurations/workflows/${query}`)
      const data = await res.json()
      if (!res.ok || !Array.isArray(data)) {
        throw createApiError(res.status, data)
      }
      setWorkflows(data)
      return data
    } catch (err) {
      setError({ error: err, fallbackKey: 'workflowUi.editor.loadFailed' })
      // Not []: an empty list closes the open workflow when root hides its tenant; a failed load must keep it open.
      return null
    }
  }, [isRoot, tenantScope])

  const fetchTenantOptions = useCallback(async () => {
    if (!isRoot) return
    try {
      const res = await apiFetch('/tenants/')
      setTenantOptions(tenantPickerOptions(res.ok ? await res.json() : [], ownTenantId))
    } catch {
      setTenantOptions(tenantPickerOptions([], ownTenantId))
    }
  }, [isRoot, ownTenantId])

  const fetchAgents = useCallback(async () => {
    try {
      const res = await apiFetch('/configurations/agents/')
      const data = await res.json()
      setAgents(data)
    } catch {
      // non-critical
    }
  }, [])

  const fetchA2aServers = useCallback(async () => {
    try {
      const res = await apiFetch('/configurations/a2a/')
      const data = await res.json()
      setA2aServers(Array.isArray(data) ? data : [])
    } catch {
      // non-critical: a2a server picker just shows the raw id if the list can't load
    }
  }, [])

  const handleNewWorkflow = () => {
    setSelectedWorkflowId(null)
    setSelectedWorkflowTenant(ownTenantId || null)
    setWorkflowMeta({
      name: 'New Workflow',
      description: '',
      short_description: '',
      long_description: '',
      default_reads: undefined,
      prompts: [],
    })
    setWorkflowDefaultModeOverride(null)
    const { nodes: n, edges: e } = createEmptyWorkflow()
    setNodes(n)
    setEdges(e)
    setWireDocNodes([{ id: 'start', type: 'start' }, { id: 'end', type: 'end' }])
    setSelectedNode(null)
    setShowConfigPanel(false)
    setConfigJsonError(null)
    setEditorMode('visual')
    setDirty(true)
    setValidationResult(null)
  }

  const loadWorkflow = useCallback((wf, { mode = 'visual' } = {}) => {
    const id = wf.id
    setSelectedWorkflowId(id)
    setSelectedWorkflowTenant(wf.tenant_id ?? null)
    setWorkflowMeta({
      name: wf.display_name || wf.name || '',
      ...entityDescriptionsForForm(wf),
      default_reads: hasField(wf, 'default_reads')
        ? normalizeContractKeyList(wf.default_reads)
        : undefined,
      execution_mode: wf.execution_mode,
      prompts: Array.isArray(wf.prompts) ? wf.prompts : [],
    })
    setWorkflowDefaultModeOverride(null)
    const { nodes: rfNodes, edges: rfEdges } = apiToReactFlow(wf)
    setNodes(rfNodes)
    setEdges(rfEdges)
    setWireDocNodes(wf.nodes || [])
    setSelectedNode(null)
    setShowConfigPanel(false)
    setConfigJsonError(null)
    const resolvedMode = mode === 'json' ? 'json' : 'visual'
    // JSON from the loaded document, not from React canvas state still holding the previous graph.
    if (resolvedMode === 'json') {
      setWorkflowJson(JSON.stringify({
        nodes: wf.nodes || [],
        edges: Array.isArray(wf.edges) ? wf.edges : [],
      }, null, 2))
      setJsonError(null)
    }
    setEditorMode(resolvedMode)
    setDirty(false)
    setValidationResult(null)
  }, [setNodes, setEdges])

  useEffect(() => {
    const init = async () => {
      setLoading(true)
      let wfs = await fetchWorkflows() ?? []
      await fetchAgents()
      await fetchA2aServers()
      await fetchTenantOptions()

      const wantedId = searchParams.get('workflow') || ''
      const wantedMode = parseWorkflowBuilderMode(searchParams.get('mode'))
      let target = wantedId ? wfs.find(w => w.id === wantedId) : null
      let missingId = null

      if (wantedId && !target && isRoot) {
        try {
          const res = await apiFetch(`/configurations/workflows/${encodeURIComponent(wantedId)}`)
          if (res.ok) {
            const wf = await res.json()
            const nextScope = scopeWithTenant(tenantScope, wf.tenant_id)
            setTenantScope(nextScope)
            wfs = await fetchWorkflows(nextScope) ?? []
            target = wfs.find(w => w.id === wantedId) || wf
          } else {
            missingId = wantedId
          }
        } catch {
          missingId = wantedId
        }
      } else if (wantedId && !target) {
        missingId = wantedId
      }

      if (missingId) setError({ key: 'workflowUi.editor.notFound', params: { id: missingId } })

      if (target) {
        loadWorkflow(target, { mode: wantedMode })
      } else if (wfs.length > 0) {
        loadWorkflow(wfs[0], { mode: missingId ? 'visual' : wantedMode })
      } else {
        handleNewWorkflow()
      }
      setLoading(false)
    }
    init()
    // Mount-only: URL is applied once; later address updates are write-only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (loading) return
    const next = workflowBuilderSearchParams({
      workflowId: selectedWorkflowId,
      mode: editorMode,
    })
    if (searchParams.toString() === next.toString()) return
    setSearchParams(next, { replace: true })
  }, [loading, selectedWorkflowId, editorMode, searchParams, setSearchParams])

  // ─── Workflow Actions ────────────────────────────────────

  const confirmClosingUnsaved = name => window.confirm(t('workflowUi.editor.confirmUnsaved', { name: maskBrand(name) || t('workflowUi.editor.untitled') }))

  const handleTenantScopeChange = async (nextScope) => {
    const closesOpenWorkflow = Boolean(selectedWorkflowId) && !scopeIncludesTenant(nextScope, selectedWorkflowTenant, ownTenantId)
    if (closesOpenWorkflow && dirty && !confirmClosingUnsaved(workflowMeta.name)) return
    const request = ++tenantScopeRequest.current
    setTenantScope(nextScope)
    // selectedWorkflowId and edits keep their values from the click while the list loads,
    // and meanwhile root may pick tenants again, open another workflow or edit this one.
    const wfs = await fetchWorkflows(nextScope)
    const now = openWorkflowNow.current
    if (!wfs || !closesOpenWorkflow || request !== tenantScopeRequest.current || now.id !== selectedWorkflowId) return
    if (now.dirty && now.edits !== edits && !confirmClosingUnsaved(now.name)) return
    if (wfs.length > 0) loadWorkflow(wfs[0])
    else handleNewWorkflow()
  }

  const buildWorkflowBody = useCallback((overrides = {}) => {
    const body = {
      name: overrides.name ?? workflowMeta.name,
      ...entityDescriptionsForSave({
        short_description: overrides.short_description ?? workflowMeta.short_description,
        long_description: overrides.long_description ?? workflowMeta.long_description,
        description: overrides.description ?? workflowMeta.description,
      }),
      nodes: cleanA2aNodes(wireDocNodes),
      edges: rfEdgesToWire(edges),
      prompts: sanitizeWorkflowPrompts(overrides.prompts ?? workflowMeta.prompts),
    }

    const defaultReads = overrides.default_reads ?? workflowMeta.default_reads
    if (defaultReads !== undefined) {
      body.default_reads = defaultReads === null ? null : normalizeContractKeyList(defaultReads)
    }
    return body
  }, [edges, wireDocNodes, workflowMeta])

  const parseJsonRaw = () => {
    try {
      const parsed = JSON.parse(workflowJson)
      if (!parsed || typeof parsed !== 'object') throw new Error('workflowUi.editor.jsonObject')
      if (!Array.isArray(parsed.nodes)) throw new Error('workflowUi.editor.jsonNodes')
      if (!Array.isArray(parsed.edges)) throw new Error('workflowUi.editor.jsonEdges')
      return { nodes: dropEmptyMapTextFields(parsed.nodes), edges: parsed.edges }
    } catch (e) {
      setJsonError(e instanceof SyntaxError ? 'workflowUi.editor.invalidJson' : e.message)
      setError({ key: 'workflowUi.editor.invalidJson' })
      return null
    }
  }

  const reportWriteFailure = (error, fallbackKey) => {
    const reason = apiRepairDetail(error, 409, 422)
    setError({ error, fallbackKey, reason })
    notify({ title: errorMessage(error, fallbackKey), message: reason, variant: 'error' })
  }

  const handleSave = async () => {
    if (clientValidationErrors.length > 0) {
      setError({ clientValidation: true })
      return
    }

    const newDisplayName = workflowMeta.name.trim()
    const duplicate = findDuplicateDisplayName(workflows, {
      name: newDisplayName,
      tenantId: selectedWorkflowTenant,
      excludeId: selectedWorkflowId,
    })
    if (duplicate) {
      setError({ key: 'workflowUi.editor.duplicate', params: { name: newDisplayName } })
      return
    }

    let body
    if (editorMode === 'json') {
      const raw = parseJsonRaw()
      if (!raw) return
      // Update canvas for visual preview (display only)
      const rf = apiToReactFlow({ nodes: raw.nodes, edges: raw.edges })
      setNodes(rf.nodes)
      setEdges(rf.edges)
      setWireDocNodes(raw.nodes)

      if (selectedNode) {
        const updated = rf.nodes.find(n => n.id === selectedNode.id)
        if (updated) setSelectedNode(updated)
      }
      // Build body directly from raw parsed JSON — no round-trip through serializer
      body = {
        name: workflowMeta.name,
        ...entityDescriptionsForSave({
          short_description: workflowMeta.short_description,
          long_description: workflowMeta.long_description,
          description: workflowMeta.description,
        }),
        nodes: raw.nodes,
        edges: raw.edges,
      }
      const dr = workflowMeta.default_reads
      if (dr !== undefined) body.default_reads = dr === null ? null : normalizeContractKeyList(dr)
      // Prompts are a form field, not part of the nodes/edges JSON, so carry them from meta.
      body.prompts = sanitizeWorkflowPrompts(workflowMeta.prompts)
    } else {
      body = buildWorkflowBody()
    }

    setSaving(true)
    setError(null)
    try {
      let res
      if (selectedWorkflowId) {
        res = await apiFetch(`/configurations/workflows/${selectedWorkflowId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
      } else {
        // Generate a wire-valid id from name + short suffix to avoid collisions.
        // Wire ids must match ^[a-z][a-z0-9_]{1,63}$, so a name like "3D Pipeline"
        // (slug "3d_pipeline") needs a letter prefix, and the whole thing must fit 64.
        let slug = workflowMeta.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')
        if (slug && !/^[a-z]/.test(slug)) slug = `wf_${slug}`
        slug = slug.slice(0, 58)
        const suffix = Date.now().toString(36).slice(-4)
        body.id = slug ? `${slug}_${suffix}` : `workflow_${suffix}`
        res = await apiFetch('/configurations/workflows/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
      }

      if (!res.ok) {
        throw await readApiError(res)
      }

      const saved = await res.json()
      const newId = saved.id || selectedWorkflowId
      const savedName = saved.display_name || saved.name || workflowMeta.name
      const nextScope = selectedWorkflowId ? tenantScope : scopeWithTenant(tenantScope, saved.tenant_id || ownTenantId)
      setSelectedWorkflowId(newId)
      setSelectedWorkflowTenant(saved.tenant_id ?? null)
      setDirty(false)
      setTenantScope(nextScope)
      await fetchWorkflows(nextScope)
      notify({ title: t('workflowUi.editor.saved', { name: maskBrand(savedName) }), variant: 'success' })
    } catch (err) {
      reportWriteFailure(err, 'workflowUi.editor.saveFailed')
    } finally {
      setSaving(false)
    }
  }

  const handleValidate = async () => {
    if (clientValidationErrors.length > 0) {
      setValidationResult({ valid: false, clientValidation: true })
      return
    }

    let valApiNodes, valApiEdges
    if (editorMode === 'json') {
      const raw = parseJsonRaw()
      if (!raw) return
      valApiNodes = raw.nodes
      valApiEdges = raw.edges
    } else {
      valApiNodes = cleanA2aNodes(wireDocNodes)
      valApiEdges = rfEdgesToWire(edges)
    }

    setValidating(true)
    setValidationResult(null)
    try {
      const dr = workflowMeta.default_reads
      const res = await apiFetch('/configurations/workflows/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nodes: valApiNodes,
          edges: valApiEdges,
          ...(dr !== undefined ? { default_reads: dr === null ? null : normalizeContractKeyList(dr) } : {}),
        }),
      })

      if (!res.ok) throw await readApiError(res)
      const data = await res.json()
      setValidationResult(data)
    } catch (err) {
      setError({ error: err, fallbackKey: 'workflowUi.editor.validationFailed' })
    } finally {
      setValidating(false)
    }
  }

  const switchToJson = () => {
    setWorkflowJson(JSON.stringify({ nodes: wireDocNodes, edges: rfEdgesToWire(edges) }, null, 2))
    setJsonError(null)
    setEditorMode('json')
  }

  const applyJson = () => {
    try {
      const parsed = JSON.parse(workflowJson)
      if (!parsed || typeof parsed !== 'object') throw new Error('workflowUi.editor.jsonObject')
      if (!Array.isArray(parsed.nodes)) throw new Error('workflowUi.editor.jsonNodes')
      if (!Array.isArray(parsed.edges)) throw new Error('workflowUi.editor.jsonEdges')
      const wireNodes = dropEmptyMapTextFields(parsed.nodes)
      const { nodes: rfNodes, edges: rfEdges } = apiToReactFlow({ nodes: wireNodes, edges: parsed.edges })
      setNodes(rfNodes)
      setEdges(rfEdges)
      setWireDocNodes(wireNodes)
      setDirty(true)
      setJsonError(null)
      setEditorMode('visual')
    } catch (e) {
      setJsonError(e instanceof SyntaxError ? 'workflowUi.editor.invalidJson' : e.message)
    }
  }

  const handleClone = async () => {
    if (!selectedWorkflowId) return
    if (isRoot && scopeSpansOtherTenants(tenantScope, ownTenantId)) {
      const sourceListed = tenantOptions.some(o => o.id === selectedWorkflowTenant)
      setCloneTarget(sourceListed ? selectedWorkflowTenant : ownTenantId)
      return
    }
    await cloneInto(null)
  }

  const cloneInto = async (targetTenantId) => {
    const cloneName = `${workflowMeta.name} (Copy)`
    let slug = cloneName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
    if (slug && !/^[a-z]/.test(slug)) slug = `wf_${slug}`
    slug = slug.slice(0, 58)
    const suffix = Date.now().toString(36).slice(-4)

    const descriptions = entityDescriptionsForSave({
      short_description: workflowMeta.short_description,
      long_description: workflowMeta.long_description,
      description: workflowMeta.description,
    })

    let body
    if (editorMode === 'json') {
      const raw = parseJsonRaw()
      if (!raw) return
      body = { name: cloneName, ...descriptions, nodes: raw.nodes, edges: raw.edges }
      const dr = workflowMeta.default_reads
      if (dr !== undefined) body.default_reads = dr === null ? null : normalizeContractKeyList(dr)
      body.prompts = sanitizeWorkflowPrompts(workflowMeta.prompts)
    } else {
      body = buildWorkflowBody({ name: cloneName })
    }
    body.id = slug ? `${slug}_${suffix}` : `workflow_${suffix}`
    if (targetTenantId) body.tenant_id = targetTenantId

    setSaving(true)
    setError(null)
    try {
      const res = await apiFetch('/configurations/workflows/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) {
        throw await readApiError(res)
      }
      const saved = await res.json()
      const copiedName = saved.display_name || saved.name || cloneName
      const nextScope = scopeWithTenant(tenantScope, saved.tenant_id || ownTenantId)
      setTenantScope(nextScope)
      const wfs = await fetchWorkflows(nextScope) ?? []
      const cloned = wfs.find(w => w.id === saved.id)
      if (cloned) loadWorkflow(cloned)
      notify({ title: t('workflowUi.editor.copied', { name: maskBrand(copiedName) }), variant: 'success' })
    } catch (err) {
      reportWriteFailure(err, 'workflowUi.editor.cloneFailed')
    } finally {
      setSaving(false)
    }
  }


  const handleDelete = async () => {
    if (!selectedWorkflowId) return
    if (!window.confirm(t('workflowUi.editor.deleteConfirm'))) return
    try {
      const res = await apiFetch(`/configurations/workflows/${selectedWorkflowId}`, { method: 'DELETE' })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        const detail = errData.detail
        if (detail?.code === 'workflow_in_use') {
          const projectsHref = workflowProjectsHref(selectedWorkflowId, 'unfinished')
          setProjectCountsKey((key) => key + 1)
          notify({
            title: t('workflowUi.editor.inUse'),
            message: t('workflowUi.editor.closeProjects'),
            variant: 'error',
            ttl: 12000,
            action: { label: t('workflowUi.editor.showProjects'), onClick: () => { notifyClear(); navigate(projectsHref) } },
          })
          return
        }
        const message = errorMessage(createApiError(res.status, errData), 'workflowUi.editor.deleteFailed')
        notify({ title: t('workflowUi.editor.deleteFailed'), message, variant: 'error' })
        return
      }
      const wfs = await fetchWorkflows() ?? []
      if (wfs.length > 0) {
        loadWorkflow(wfs[0])
      } else {
        handleNewWorkflow()
      }
    } catch (err) {
      notify({
        title: t('workflowUi.editor.deleteFailed'),
        message: errorMessage(err, 'workflowUi.editor.deleteFailed'),
        variant: 'error',
      })
    }
  }

  // ─── React Flow Callbacks ────────────────────────────────

  const onConnect = useCallback((params) => {
    const sourceNode = nodes.find(n => n.id === params.source)
    const isApprovalGate = sourceNode?.data?.nodeType === 'approval_gate'
    const condition = params.sourceHandle || (isApprovalGate ? 'approved' : null)

    const newEdge = {
      ...params,
      id: `e-${params.source}-${params.target}-${Date.now()}`,
      type: condition ? 'conditionalEdge' : 'default',
      data: { condition: condition || 'default' },
      animated: condition === 'rejected',
      markerEnd: { type: MarkerType.ArrowClosed },
    }
    setEdges((eds) => addEdge(newEdge, eds))
    setDirty(true)
  }, [nodes, setEdges])

  const onNodeClick = useCallback((_, node) => {
    setSelectedNode(node)
    setShowConfigPanel(true)
  }, [])

  const onPaneClick = useCallback(() => {
    setConfigJsonError(null)
    setSelectedNode(null)
    setShowConfigPanel(false)
  }, [])

  const handleNodeUpdate = useCallback((nodeId, newData) => {
    setNodes((nds) =>
      nds.map((n) =>
        n.id === nodeId ? { ...n, data: { ...n.data, ...newData } } : n
      )
    )
    setSelectedNode((current) =>
      current?.id === nodeId ? { ...current, data: { ...current.data, ...newData } } : current
    )
    setWireDocNodes(prev => prev.map(n =>
      n.id === nodeId ? applyNodeFormPatch(n, newData) : n
    ))
    setDirty(true)
  }, [setNodes])

  const handleNodesChange = useCallback((changes) => {
    onNodesChange(changes)
    const removedIds = new Set(changes.filter(c => c.type === 'remove').map(c => c.id))
    if (removedIds.size > 0) {
      setWireDocNodes(prev => prev.filter(n => !removedIds.has(n.id)))
    }
    if (changes.some(c => c.type === 'position' || c.type === 'remove')) {
      setDirty(true)
    }
  }, [onNodesChange])
  
  const handleEdgesChange = useCallback((changes) => {
    onEdgesChange(changes)
    if (changes.some(c => c.type === 'remove')) {
      setDirty(true)
    }
  }, [onEdgesChange])

  // ─── Drag & Drop from Palette ────────────────────────────

  const onDragOver = useCallback((e) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
  }, [])

  const onDrop = useCallback((e) => {
    e.preventDefault()
    const type = e.dataTransfer.getData('application/reactflow-type')
    if (!type || !reactFlowInstance.current) return

    const position = reactFlowInstance.current.screenToFlowPosition({
      x: e.clientX,
      y: e.clientY,
    })

    const newNode = createNewNode(type, position, nodes)
    setNodes((nds) => [...nds, newNode])
    setWireDocNodes(prev => [...prev, { id: newNode.id, type }])
    setDirty(true)
  }, [nodes, setNodes])

  const onDragStart = (e, nodeType) => {
    e.dataTransfer.setData('application/reactflow-type', nodeType)
    e.dataTransfer.effectAllowed = 'move'
  }

  // ─── Render ──────────────────────────────────────────────

  const setWorkflowDefaultReads = (value) => {
    setWorkflowMeta((meta) => ({
      ...meta,
      default_reads: value,
    }))
    setDirty(true)
  }

  const updateWorkflowDefaultMode = (mode) => {
    setWorkflowDefaultModeOverride(mode)
    setNodes((currentNodes) => normalizeNodesForWorkflowDefaultMode(currentNodes, mode))
    setSelectedNode((currentNode) =>
      currentNode ? normalizeNodeReadsForWorkflowDefaultMode(currentNode, mode) : currentNode
    )
    // Sync $workflow_defaults token resolution to wireDocNodes
    if (['legacy', 'full', 'none'].includes(mode)) {
      setWireDocNodes(prev => prev.map(wireNode => {
        const reads = normalizeContractKeyList(wireNode.reads)
        if (!reads.includes(WORKFLOW_DEFAULT_READS_TOKEN)) return wireNode
        const extraReads = reads.filter(
          key => key !== WORKFLOW_DEFAULT_READS_TOKEN && key !== FULL_CONTEXT_READS_TOKEN
        )
        const result = { ...wireNode }
        if (mode === 'legacy') delete result.reads
        else if (mode === 'full') result.reads = [FULL_CONTEXT_READS_TOKEN]
        else result.reads = extraReads
        return result
      }))
    }
    const currentReads = normalizeContractKeyList(workflowMeta.default_reads)
    const currentExtra = withoutKeys(currentReads, [FULL_CONTEXT_READS_TOKEN, ...SYSTEM_BASE_READ_KEYS])
    if (mode === 'legacy') {
      setWorkflowDefaultReads(undefined)
    } else if (mode === 'none') {
      setWorkflowDefaultReads([])
    } else if (mode === 'full') {
      setWorkflowDefaultReads([FULL_CONTEXT_READS_TOKEN])
    } else if (mode === 'system_base') {
      setWorkflowDefaultReads(mergeContractKeys(SYSTEM_BASE_READ_KEYS, currentExtra))
    } else {
      setWorkflowDefaultReads(currentExtra)
    }
  }

  const updateWorkflowDefaultKeys = (keys) => {
    const mode = workflowDefaultModeOverride ?? getWorkflowDefaultMode(workflowMeta.default_reads)
    if (mode === 'system_base') {
      setWorkflowDefaultReads(mergeContractKeys(
        SYSTEM_BASE_READ_KEYS,
        withoutKeys(keys, SYSTEM_BASE_READ_KEYS),
      ))
    } else {
      setWorkflowDefaultReads(normalizeContractKeyList(keys))
    }
  }

  if (loading) {
    return <LoadingState className="min-h-screen bg-canvas" />
  }

  const defaultReadsValues = normalizeContractKeyList(workflowMeta.default_reads)
  const defaultReadsMode = workflowDefaultModeOverride ?? getWorkflowDefaultMode(workflowMeta.default_reads)
  const defaultReadsEditable = defaultReadsMode === 'system_base' || defaultReadsMode === 'custom'
  const defaultReadsExtraValues = !defaultReadsEditable
    ? []
    : defaultReadsMode === 'system_base'
      ? withoutKeys(defaultReadsValues, SYSTEM_BASE_READ_KEYS)
      : defaultReadsValues
  const defaultReadSuggestions = defaultReadsMode === 'system_base'
    ? withoutKeys(READ_KEY_SUGGESTIONS, SYSTEM_BASE_READ_KEYS)
    : READ_KEY_SUGGESTIONS
  const effectiveDefaultReadsText = defaultReadsMode === 'legacy'
    ? t('workflowUi.editor.legacyDump')
    : defaultReadsMode === 'full'
      ? t('workflowUi.editor.availableContext')
      : defaultReadsValues.length > 0
        ? maskBrand(defaultReadsValues.join(', '))
        : t('workflowUi.editor.noDefaultContext')
  const selectedListedWorkflow = workflows.find(w => w.id === selectedWorkflowId)
  const authorshipLine = selectedWorkflowId
    ? maskBrand(workflowAuthorshipLine(selectedListedWorkflow, { t, formatDate }))
    : null
  const bannerError = !error ? null : error.clientValidation
    ? maskBrand(clientValidationErrors.join('; '))
    : error.key ? maskBrand(t(error.key, error.params)) : errorMessage(error.error, error.fallbackKey)
  const validationErrors = validationResult?.clientValidation ? clientValidationErrors : (validationResult?.errors || [])

  return (
    <div className="h-full bg-canvas flex flex-col overflow-y-auto">
      {/* ── Toolbar ──────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-3 px-4 py-2 bg-paper border-b border-hairline shrink-0">
        {isRoot && (
          <WorkflowTenantPicker
            options={tenantOptions}
            scope={tenantScope}
            ownTenantId={ownTenantId}
            onChange={handleTenantScopeChange}
          />
        )}

        <WorkflowPicker
          workflows={workflows}
          currentWorkflowId={selectedWorkflowId}
          currentName={workflowMeta.name}
          currentTenantId={selectedWorkflowTenant}
          dirty={dirty}
          showTenants={isRoot}
          onSelect={loadWorkflow}
          onNew={handleNewWorkflow}
        />

        {/* Workflow name input */}
        <input
          type="text"
          value={workflowMeta.name}
          onChange={(e) => { setWorkflowMeta(m => ({ ...m, name: e.target.value })); setDirty(true) }}
          className="px-2 py-1.5 bg-paper border border-control-line rounded text-sm text-ink w-48 disabled:bg-mist-soft disabled:text-ash"
          aria-label={t('workflowUi.editor.workflowName')}
          placeholder={t('workflowUi.editor.workflowName')}
        />

        <div
          className="inline-flex rounded border border-hairline overflow-hidden"
          role="group"
          aria-label={t('workflowUi.editor.editorMode')}
        >
          <button
            type="button"
            aria-pressed={editorMode === 'visual'}
            onClick={() => editorMode === 'json' ? applyJson() : undefined}
            className={`px-3 py-1.5 text-sm font-medium ${
              editorMode === 'visual'
                ? 'bg-mist text-ink'
                : 'bg-paper text-graphite hover:bg-mist-soft'
            }`}
          >
            {t('workflowUi.editor.visual')}
          </button>
          <button
            type="button"
            aria-pressed={editorMode === 'json'}
            onClick={() => editorMode === 'visual' ? switchToJson() : undefined}
            className={`px-3 py-1.5 text-sm font-medium border-l border-hairline ${
              editorMode === 'json'
                ? 'bg-mist text-ink'
                : 'bg-paper text-graphite hover:bg-mist-soft'
            }`}
          >
            JSON
          </button>
        </div>

        <div className="flex-1" />

        {/* Action buttons */}
        <button
          onClick={handleValidate}
          disabled={validating}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-paper border border-hairline rounded text-sm text-ink hover:bg-mist-soft disabled:opacity-50"
        >
          {validating ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
          {t('workflowUi.editor.validate')}
        </button>

        <button
          onClick={handleSave}
          disabled={saving || clientValidationErrors.length > 0}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-action hover:bg-action-hover rounded text-sm text-action-fg disabled:opacity-50"
        >
          {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          {t('workflowUi.editor.save')}
        </button>

        {selectedWorkflowId && (
          <button
            onClick={handleClone}
            disabled={saving}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-paper border border-hairline rounded text-sm text-ink hover:bg-mist-soft disabled:opacity-50"
          >
            <Copy className="w-3.5 h-3.5" /> {t('workflowUi.editor.clone')}
          </button>
        )}

        {selectedWorkflowId && (
          <button
            onClick={handleDelete}
            aria-label={t('workflowUi.editor.delete')}
            title={t('workflowUi.editor.delete')}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-danger-soft border border-danger-line rounded text-sm text-danger hover:bg-danger-soft"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}

      </div>

      <div className="flex items-start gap-3 px-4 py-2 bg-paper border-b border-hairline shrink-0">
        <div className="flex-1 min-w-0">
          <div className="text-xs font-medium text-graphite mb-1">{t('workflowUi.editor.shortDescription')}</div>
          <textarea
            maxLength={SHORT_DESCRIPTION_MAX_LEN}
            value={workflowMeta.short_description ?? ''}
            onChange={(e) => { setWorkflowMeta(m => ({ ...m, short_description: e.target.value })); setDirty(true) }}
            placeholder={t('workflowUi.editor.shortDescription')}
            rows={2}
            className="w-full max-w-3xl px-2 py-1.5 bg-paper border border-control-line rounded text-sm text-ink disabled:bg-mist-soft disabled:text-ash resize-y"
          />
        </div>
      </div>

      <div className="bg-paper border-b border-hairline shrink-0">
        <div className="flex items-center gap-2 px-4 py-2">
          <button
            type="button"
            onClick={toggleLongDescOpen}
            aria-expanded={longDescOpenPreferred}
            className="min-w-0 flex-1 flex items-center gap-2 text-left hover:bg-mist-soft focus:outline-none focus-visible:ring-1 focus-visible:ring-ink focus-visible:ring-inset rounded-sm -mx-1 px-1 py-0.5"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 text-ash shrink-0 transition-transform ${longDescOpenPreferred ? '' : '-rotate-90'}`}
              aria-hidden
            />
            <span className="text-sm font-medium text-graphite">{t('workflowUi.editor.longDescription')}</span>
            {authorshipLine && !longDescOpenPreferred && (
              <span className="text-xs text-ash truncate min-w-0" title={authorshipLine}>{authorshipLine}</span>
            )}
          </button>
          {!longDescOpenPreferred && (
            <span className="text-xs text-ash shrink-0">
              <WorkflowProjectsLink workflowId={selectedWorkflowId} counts={projectCounts} />
            </span>
          )}
        </div>
        {longDescOpenPreferred && (
          <div className="px-4 pb-2">
            <textarea
              value={workflowMeta.long_description ?? ''}
              onChange={(e) => { setWorkflowMeta(m => ({ ...m, long_description: e.target.value })); setDirty(true) }}
              placeholder={t('workflowUi.editor.optionalDetails')}
              rows={2}
              className="w-full max-w-3xl px-2 py-1.5 bg-paper border border-control-line rounded text-sm text-ink disabled:bg-mist-soft disabled:text-ash resize-y"
            />
            {authorshipLine && (
              <div className="mt-1.5 text-xs text-ash" title={authorshipLine}>
                {authorshipLine}
                <WorkflowProjectsLink workflowId={selectedWorkflowId} counts={projectCounts} />
              </div>
            )}
          </div>
        )}
      </div>

      <div className="bg-paper border-b border-hairline shrink-0">
        <button
          type="button"
          onClick={togglePromptsOpen}
          aria-expanded={promptsExpanded}
          className="w-full flex items-center gap-2 px-4 py-2 text-left hover:bg-mist-soft focus:outline-none focus-visible:ring-1 focus-visible:ring-ink focus-visible:ring-inset"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 text-ash shrink-0 transition-transform ${promptsExpanded ? '' : '-rotate-90'}`}
            aria-hidden
          />
          <span className="text-sm font-medium text-graphite">
            {t('workflowUi.editor.promptsCount', { count: (workflowMeta.prompts || []).length })}
          </span>
          <span className="text-xs text-ash">{t('workflowUi.editor.promptsHelp')}</span>
        </button>
        {promptsExpanded && (
          <div className="flex items-start gap-3 px-4 pb-2">
            <div className="w-36 shrink-0" aria-hidden />
            <div className="flex flex-col gap-2 min-w-[340px] max-w-3xl flex-1">
              {(workflowMeta.prompts || []).map((p, i) => (
                <div key={i} className="flex items-start gap-2">
                  <input
                    type="text"
                    value={p.name ?? ''}
                    onChange={(e) => { const v = e.target.value; setWorkflowMeta(m => ({ ...m, prompts: (m.prompts || []).map((row, idx) => idx === i ? { ...row, name: v } : row) })); setDirty(true) }}
                    maxLength={WORKFLOW_PROMPT_NAME_MAX_LEN}
                    placeholder={t('workflowUi.editor.name')}
                    className="w-40 px-2 py-1.5 bg-paper border border-control-line rounded text-sm text-ink disabled:bg-mist-soft disabled:text-ash"
                  />
                  <textarea
                    value={p.text ?? ''}
                    onChange={(e) => { const v = e.target.value; setWorkflowMeta(m => ({ ...m, prompts: (m.prompts || []).map((row, idx) => idx === i ? { ...row, text: v } : row) })); setDirty(true) }}
                    maxLength={WORKFLOW_PROMPT_TEXT_MAX_LEN}
                    placeholder={t('workflowUi.editor.promptPlaceholder')}
                    rows={2}
                    className="flex-1 px-2 py-1.5 bg-paper border border-control-line rounded text-sm text-ink disabled:bg-mist-soft disabled:text-ash resize-y"
                  />
                  <button
                    type="button"
                    onClick={() => { setWorkflowMeta(m => ({ ...m, prompts: (m.prompts || []).filter((_, idx) => idx !== i) })); setDirty(true) }}
                    aria-label={t('workflowUi.editor.removePrompt')}
                    title={t('workflowUi.editor.removePrompt')}
                    className="p-1.5 text-ash hover:text-danger/80 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => { setWorkflowMeta(m => ({ ...m, prompts: [...(m.prompts || []), { name: '', text: '' }] })); setDirty(true) }}
                className="self-start flex items-center gap-1.5 px-2 py-1 text-xs text-success hover:underline"
              >
                <Plus className="w-3 h-3" /> {t('workflowUi.editor.addPrompt')}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex items-start gap-3 px-4 py-2 bg-paper border-b border-hairline shrink-0">
        <div className="w-36 pt-1">
          <div className="text-xs font-medium text-graphite">{t('workflowUi.editor.defaultReads')}</div>
          <div className="text-xs text-ash">{t('workflowUi.editor.readsInherited')}</div>
        </div>
        <div className="flex flex-col gap-1.5 min-w-[340px] max-w-[560px] flex-1">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => updateWorkflowDefaultMode('legacy')}
              className={`px-2 py-1 rounded border text-xs disabled:opacity-50 ${
                defaultReadsMode === 'legacy'
                  ? 'bg-mist border-ink text-ink'
                  : 'bg-mist-soft border-hairline text-ash hover:text-ink'
              }`}
            >
              {t('workflowUi.editor.legacyReads')}
            </button>
            <button
              type="button"
              onClick={() => updateWorkflowDefaultMode('system_base')}
              className={`px-2 py-1 rounded border text-xs disabled:opacity-50 ${
                defaultReadsMode === 'system_base'
                  ? 'bg-mist border-ink text-ink'
                  : 'bg-mist-soft border-hairline text-ash hover:text-ink'
              }`}
            >
              {t('workflowUi.editor.systemReads')}
            </button>
            <button
              type="button"
              onClick={() => updateWorkflowDefaultMode('custom')}
              className={`px-2 py-1 rounded border text-xs disabled:opacity-50 ${
                defaultReadsMode === 'custom'
                  ? 'bg-mist border-ink text-ink'
                  : 'bg-mist-soft border-hairline text-ash hover:text-ink'
              }`}
            >
              {t('workflowUi.editor.customReads')}
            </button>
            <button
              type="button"
              onClick={() => updateWorkflowDefaultMode('none')}
              className={`px-2 py-1 rounded border text-xs disabled:opacity-50 ${
                defaultReadsMode === 'none'
                  ? 'bg-mist border-ink text-ink'
                  : 'bg-mist-soft border-hairline text-ash hover:text-ink'
              }`}
            >
              {t('workflowUi.editor.noContext')}
            </button>
            <button
              type="button"
              onClick={() => updateWorkflowDefaultMode('full')}
              className={`px-2 py-1 rounded border text-xs disabled:opacity-50 ${
                defaultReadsMode === 'full'
                  ? 'bg-mist border-ink text-ink'
                  : 'bg-mist-soft border-hairline text-ash hover:text-ink'
              }`}
            >
              {t('workflowUi.editor.fullContext')}
            </button>
          </div>
          {defaultReadsMode === 'system_base' && (
            <div className="flex flex-wrap gap-1">
              {SYSTEM_BASE_READ_KEYS.map(key => (
                <span
                  key={key}
                  className="px-1.5 py-0.5 text-xs bg-mist border border-hairline rounded text-graphite"
                >
                  {t('workflowUi.editor.lockedKey', { key })}
                </span>
              ))}
            </div>
          )}
          {defaultReadsEditable && (
            <ChipInput
              values={defaultReadsExtraValues}
              onChange={updateWorkflowDefaultKeys}
              suggestions={defaultReadSuggestions}
              placeholder={t('workflowUi.editor.addReadKeys')}
            />
          )}
          <div className="inline-flex w-fit max-w-full items-center gap-1.5 rounded-md border border-info-line bg-info-soft px-2 py-1 text-xs">
            <span className="font-medium uppercase tracking-wide text-info">{t('workflowUi.editor.effectiveDefaults')}</span>
            <span className="truncate text-ink">{effectiveDefaultReadsText}</span>
          </div>
        </div>
      </div>

      {/* Validation / Error bar */}
      {(error || validationResult || clientValidationErrors.length > 0) && (
        <div className={`px-4 py-2 text-sm shrink-0 ${
          error ? 'bg-danger-soft text-danger' :
          validationResult?.valid ? 'bg-success-soft text-success' :
          'bg-danger-soft text-danger'
        }`}>
          {bannerError && <><AlertTriangle className="w-3.5 h-3.5 inline mr-1" />{bannerError}</>}
          {error?.reason && <p className="break-words">{error.reason}</p>}
          {!error && !validationResult && clientValidationErrors.length > 0 && (
            <><AlertTriangle className="w-3.5 h-3.5 inline mr-1" />
              {maskBrand(clientValidationErrors.join('; '))}
            </>
          )}
          {!error && validationResult?.valid && <><CheckCircle className="w-3.5 h-3.5 inline mr-1" />{t('workflowUi.editor.valid')}</>}
          {!error && validationResult && !validationResult.valid && (
            <><AlertTriangle className="w-3.5 h-3.5 inline mr-1" />
              {validationResult.clientValidation ? maskBrand(validationErrors.join('; ')) : t('workflowUi.editor.validationFailed')}
              {!validationResult.clientValidation && validationErrors.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer">{t('common.technicalDetails')}</summary>
                  <ul className="list-disc pl-5">{validationErrors.map((detail, index) => <li key={index}>{maskBrand(detail)}</li>)}</ul>
                </details>
              )}
            </>
          )}
          <button
            onClick={() => { setError(null); setValidationResult(null) }}
            className="ml-3 text-xs underline opacity-70 hover:opacity-100"
          >{t('workflowUi.editor.dismiss')}</button>
        </div>
      )}

      <ConfirmDialog
        open={cloneTarget !== null}
        title={t('workflowUi.editor.cloneTenant')}
        message={t('workflowUi.editor.cloneTenantHelp')}
        confirmLabel={t('workflowUi.editor.clone')}
        variant="primary"
        onConfirm={() => {
          const target = cloneTarget
          setCloneTarget(null)
          cloneInto(target)
        }}
        onClose={() => setCloneTarget(null)}
      >
        <select
          value={cloneTarget || ''}
          onChange={(e) => setCloneTarget(e.target.value)}
          aria-label={t('workflowUi.editor.cloneTenant')}
          className="w-full px-3 py-2 bg-paper border border-control-line rounded text-sm text-ink"
        >
          {tenantOptions.map(option => (
            <option key={option.id} value={option.id}>{maskBrand(option.label)}</option>
          ))}
        </select>
      </ConfirmDialog>

      {/* ── Main Content ──────────────────────────────────── */}
      {/* Without a floor, tall panels above (open Example prompts) squeeze the canvas to nothing; the page scrolls instead. */}
      <div className={`flex min-h-[480px] flex-col overflow-hidden lg:flex-row ${editorMode === 'json' ? 'flex-1' : 'flex-none lg:flex-1'}`}>
        {editorMode === 'json' ? (
          <div className="flex-1 flex flex-col p-4 gap-3 overflow-auto">
            {jsonError && (
              <div className="text-sm text-danger bg-danger-soft border border-danger-line rounded px-3 py-2">
                {t(jsonError)}
              </div>
            )}
            <div className="flex flex-col flex-1 min-h-0">
              <span className="text-xs text-ash mb-1">{t('workflowUi.editor.jsonHeading')}</span>
              <div className="flex-1 min-h-0 border border-hairline rounded overflow-hidden">
                <Editor
                  height="100%"
                  language="json"
                  value={workflowJson}
                  path="internal://workflow-editor/main"
                  onChange={v => { setWorkflowJson(v ?? ''); setJsonError(null); setDirty(true) }}
                  beforeMount={monaco => {
                    monacoRef.current = monaco
                    if (nodeSchema) _registerMonacoSchema(monaco, nodeSchema)
                  }}
                  onMount={(_editor, monaco) => {
                    monacoRef.current = monaco
                    if (nodeSchema) _registerMonacoSchema(monaco, nodeSchema)
                  }}
                  options={{
                    minimap: { enabled: false },
                    fontSize: 12,
                    lineNumbers: 'on',
                    wordWrap: 'on',
                    scrollBeyondLastLine: false,
                    automaticLayout: true,
                  }}
                />
              </div>
            </div>
            <p className="text-xs text-ash">{t('workflowUi.editor.saveJsonHelp')}</p>
          </div>
        ) : (
          <>
            {/* Palette sidebar */}
            <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-hairline bg-paper p-3 lg:w-[180px] lg:flex-col lg:items-stretch lg:border-b-0 lg:border-r">
              <h3 className="shrink-0 text-xs font-semibold uppercase tracking-wider text-ash lg:mb-1">
                {t('workflowUi.editor.palette')}
              </h3>
              {NODE_PALETTE.map(item => {
                const Icon = item.icon
                return (
                  <div
                    key={item.type}
                    draggable
                    onDragStart={(e) => onDragStart(e, item.type)}
                    className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded border px-3 py-2 text-xs font-medium select-none cursor-grab active:cursor-grabbing lg:whitespace-normal ${item.classes}`}
                  >
                    <GripVertical className="w-3 h-3 opacity-40 shrink-0" />
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    {t(`workflowUi.node.type.${item.type}`, { defaultValue: item.label })}
                  </div>
                )
              })}
            </div>

        {/* React Flow canvas */}
        <div className="relative min-h-[360px] min-w-0 flex-1" ref={reactFlowWrapper}>
          <ReactFlow ariaLabelConfig={flowLabels}
            nodes={nodes}
            edges={edges}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={onConnect}
            onNodeClick={onNodeClick}
            onPaneClick={onPaneClick}
            onInit={(instance) => { reactFlowInstance.current = instance }}
            onDrop={onDrop}
            onDragOver={onDragOver}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            defaultMarkerColor={paletteCss.ash}
            defaultEdgeOptions={defaultEdgeOptions}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            deleteKeyCode={['Backspace', 'Delete']}
          >
            <Controls />
            <MiniMap nodeColor={minimapNodeColor} />
            <Background gap={20} size={1} />
          </ReactFlow>
        </div>

        {/* Config panel */}
        {showConfigPanel && selectedNode && (
          <NodeConfigPanel
            node={selectedNode}
            agents={agents}
            a2aServers={a2aServers}
            allNodes={nodes}
            workflowDefaultReads={workflowMeta.default_reads}
            workflowDefaultMode={defaultReadsMode}
            workflowExecutionMode={workflowMeta.execution_mode}
            panelWidth={panelWidth}
            onPanelWidthChange={handlePanelWidthChange}
            onUpdate={handleNodeUpdate}
            onClose={() => {
              setConfigJsonError(null)
              setShowConfigPanel(false)
              setSelectedNode(null)
            }}
            onSwitchToJson={switchToJson}
            onJsonFieldErrorChange={setConfigJsonError}
          />

        )}
      </>
    )}
  </div>
</div>
)
}
