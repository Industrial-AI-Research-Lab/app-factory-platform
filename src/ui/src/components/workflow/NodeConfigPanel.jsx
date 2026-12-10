import { useTranslation } from '../../localization/useTranslation'
import { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { X, ExternalLink, ChevronDown, ChevronRight } from 'lucide-react'
import { maskBrand } from '../../utils/brand'
import ChipInput from '../ChipInput'
import A2aNodeFields from './A2aNodeFields'
import ToolNodeFields from './ToolNodeFields'
import MapNodeFields from './MapNodeFields'
import { FieldErrors, FieldLabel } from './panelFields'
import { inputClass } from './inputClass'
import Editor from '../../localization/LocalizedCodeEditor'
import {
  FULL_CONTEXT_READS_TOKEN,
  READ_KEY_SUGGESTIONS,
  WORKFLOW_DEFAULT_READS_TOKEN,
  WRITE_KEY_SUGGESTIONS,
  collectContextKeyOptions,
  mergeContractKeys,
  normalizeContractKeyList,
  withoutKeys,
} from '../../utils/workflow_serializer'
import { getNodeValidationIssues, issuesForField } from '../../utils/workflow_validation'
import {
  DESCRIPTION_ROWS_DEFAULT,
  PANEL_WIDTH_DEFAULT,
  PANEL_WIDTH_MAX,
  PANEL_WIDTH_MIN,
  clampPanelWidth,
} from '../../utils/workflowBuilderLayout'

const NODE_TYPE_FIELDS = {
  start: [],
  end: [],
  // phase has no 'label': Phase Label doubles as the display name (merged).
  phase: ['task_type', 'description', 'agent_selection', 'agent_type', 'phase_label', 'reads', 'writes', 'can_delegate', 'max_retries', 'output_schema', 'reviewers'],
  approval_gate: ['label', 'description', 'interaction_schema'],
  execution: ['label', 'description'],
  deploy: ['label', 'description'],
  // a2a_agent renders label/description here; server_id + structured reads/writes are
  // handled by the dedicated A2aNodeFields block (those are dicts, not phase string keys).
  a2a_agent: ['label', 'description'],
  validator: ['label', 'checks'],
  // Unlike phase, tool and map nodes keep label as the display name; their phase_label is edited in ToolNodeFields / MapNodeFields.
  tool: ['label', 'description'],
  // No agent_selection: a map node always selects its agent directly.
  map: ['label', 'description', 'agent_type', 'reads'],
}

const TOOL_NODE_FORM_FIELDS = ['phase_label', 'operation', 'server', 'binding', 'reads', 'writes']
const MAP_NODE_FORM_FIELDS = [
  'phase_label', 'agent_selection', 'items_from', 'item_key', 'task_type', 'binding', 'batch_size',
  'concurrency', 'max_item_attempts', 'writes', 'item_checks',
]

const AGENT_SELECTION_OPTIONS = ['auction', 'direct']

function normalizePhaseValue(value) {
  return String(value || '').trim().toLowerCase()
}

function hasField(obj, field) {
  return Object.prototype.hasOwnProperty.call(obj || {}, field) && obj[field] != null
}

function getReadsMode(form) {
  if (!hasField(form, 'reads')) return 'inherit'
  const reads = normalizeContractKeyList(form.reads)
  if (reads.length === 0) return 'none'
  if (reads.includes(FULL_CONTEXT_READS_TOKEN)) return 'full'
  if (reads.includes(WORKFLOW_DEFAULT_READS_TOKEN)) return 'default_extra'
  return 'custom'
}

function getEffectiveReadsDetails(mode, reads, workflowDefaultReads, t) {
  if (mode === 'inherit' && workflowDefaultReads == null) {
    return { badge: t('workflowUi.node.legacyFull'), text: t('workflowUi.editor.legacyDump'), keys: [] }
  }
  const defaults = normalizeContractKeyList(workflowDefaultReads)
  const keys = mode === 'inherit' ? defaults
    : mode === 'default_extra' ? mergeContractKeys(defaults, reads.filter(key => key !== WORKFLOW_DEFAULT_READS_TOKEN))
      : reads
  if (mode === 'full' || (mode !== 'none' && keys.includes(FULL_CONTEXT_READS_TOKEN))) {
    return { badge: t('workflowUi.node.fullContext'), text: t('workflowUi.editor.availableContext'), keys: [] }
  }
  if (mode === 'none' || !keys.length) {
    const text = t('workflowUi.node.noContext')
    return { badge: text, text, keys: [] }
  }
  return { badge: t('workflowUi.node.keyCount', { count: keys.length }), keys }
}

function getWorkflowDefaultReadState(workflowDefaultReads, workflowDefaultMode) {
  if (['legacy', 'full', 'none'].includes(workflowDefaultMode)) {
    return workflowDefaultMode
  }
  if (workflowDefaultReads == null) return 'legacy'
  const defaults = normalizeContractKeyList(workflowDefaultReads)
  if (defaults.includes(FULL_CONTEXT_READS_TOKEN)) return 'full'
  if (defaults.length === 0) return 'none'
  return 'concrete'
}

function getSelectableReadsMode(mode, workflowDefaultReads, workflowDefaultMode) {
  if (mode !== 'default_extra') return mode
  const defaultState = getWorkflowDefaultReadState(workflowDefaultReads, workflowDefaultMode)
  if (defaultState === 'concrete') return mode
  if (defaultState === 'full') return 'full'
  if (defaultState === 'legacy') return 'inherit'
  return 'custom'
}

function ModeButton({ active, disabled, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`px-2 py-1 rounded border text-xs transition-colors disabled:opacity-50 ${
        active
          ? 'bg-mist border-ink text-ink'
          : 'bg-mist-soft border-hairline text-ash hover:text-ink hover:border-ink/20'
      }`}
    >
      {children}
    </button>
  )
}

export const FIELD_SCHEMAS = {
  output_schema: { type: 'object', additionalProperties: true },
  checks: {
    type: 'array',
    items: {
      type: 'object',
      required: ['key'],
      properties: {
        key: { type: 'string' },
        kind: { type: 'string', enum: ['structural', 'json_schema', 'phase_output_schema'] },
        type: { type: 'string', enum: ['dict', 'array', 'string', 'number', 'bool'] },
        min_length: { type: 'integer', minimum: 0 },
        max_length: { type: 'integer', minimum: 0 },
        required_keys: { type: 'array', items: { type: 'string' } },
        json_schema: { type: 'object' },
        source_phase_id: { type: 'string' },
      },
      additionalProperties: true,
    },
  },
  reviewers: {
    type: 'object',
    properties: {
      targets: {
        type: 'object',
        additionalProperties: {
          type: 'object',
          properties: {
            human: { type: 'string', enum: ['post'] },
            critic: { type: 'array', items: { type: 'string', enum: ['pre', 'post'] } },
          },
        },
      },
      default: {
        type: 'object',
        properties: {
          human: { type: 'string', enum: ['post'] },
          critic: { type: 'array', items: { type: 'string', enum: ['pre', 'post'] } },
        },
      },
    },
  },
  interaction_schema: {
    type: 'object',
    properties: {
      type: { type: 'string' },
    },
    additionalProperties: true,
  },
}

const MONACO_MARKER_ERROR = 8
const MONACO_JSON_FIELD_HEIGHT = { collapsed: '120px', expanded: '360px' }

export function buildNodeFieldSchemas(t) {
  const checks = FIELD_SCHEMAS.checks
  const checkProperties = checks.items.properties
  const interaction = FIELD_SCHEMAS.interaction_schema
  const schemas = {
    ...FIELD_SCHEMAS,
    checks: {
      ...checks,
      items: {
        ...checks.items,
        properties: {
          ...checkProperties,
          key: { ...checkProperties.key, description: t('workflowUi.json.contextKey', { example: 'plan.tasks' }) },
          source_phase_id: { ...checkProperties.source_phase_id, description: t('workflowUi.json.sourcePhase') },
        },
      },
    },
    interaction_schema: {
      ...interaction,
      properties: {
        ...interaction.properties,
        type: { ...interaction.properties.type, description: t('workflowUi.json.schemaType') },
      },
    },
  }
  return Object.entries(schemas).map(([field, schema]) => {
    const uri = `internal://node-field/${field}`
    return { uri, fileMatch: [uri], schema }
  })
}

function registerFieldSchemas(monaco, t) {
  monaco.languages.json.jsonDefaults.setDiagnosticsOptions({
    validate: true,
    allowComments: false,
    schemas: buildNodeFieldSchemas(t),
    schemaValidation: 'error',
  })
}

export function jsonFieldTypeError(parsed, validateArray) {
  if (validateArray && !Array.isArray(parsed)) {
    return { key: 'workflowUi.json.arrayExample', params: { example: '[{ "key": "plan.tasks", "type": "array" }]' } }
  }
  if (!validateArray && (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))) {
    return { key: 'workflowUi.json.objectExample', params: { example: '{ "type": "object", "properties": {} }' } }
  }
  return null
}

export function jsonFieldHasSchemaError(markers) {
  return (markers || []).some(marker => marker.severity === MONACO_MARKER_ERROR)
}

export function jsonFieldSchemaErrorMessage(markers) {
  const marker = (markers || []).find(item => item.severity === MONACO_MARKER_ERROR)
  return marker?.message ? { message: marker.message } : { key: 'workflowUi.json.schemaMismatch' }
}

export function translateJsonFieldError(t, error) {
  if (!error) return null
  return error.key ? t(error.key, error.params) : maskBrand(error.message)
}

function schemaEnumError(value, schema) {
  if (!schema?.enum) return null
  // JSON null is an explicit value; Monaco rejects it for enum — sync must too
  if (value === null || !schema.enum.includes(value)) {
    return { key: 'workflowUi.json.enum', params: { values: schema.enum.join(', ') } }
  }
  return null
}

function schemaPrimitiveError(value, schema) {
  if (!schema?.type) return null

  if (schema.type === 'integer') {
    if (typeof value !== 'number' || !Number.isInteger(value)) {
      return { key: 'workflowUi.json.integer' }
    }
    if (schema.minimum != null && value < schema.minimum) {
      return { key: 'workflowUi.json.minimum', params: { value: schema.minimum } }
    }
    if (schema.maximum != null && value > schema.maximum) {
      return { key: 'workflowUi.json.maximum', params: { value: schema.maximum } }
    }
    return null
  }

  if (schema.type === 'number') {
    if (typeof value !== 'number') return { key: 'workflowUi.json.number' }
    return null
  }

  if (schema.type === 'string') {
    if (typeof value !== 'string') return { key: 'workflowUi.json.string' }
    return null
  }

  if (schema.type === 'boolean') {
    if (typeof value !== 'boolean') return { key: 'workflowUi.json.boolean' }
    return null
  }

  return null
}

function validateAgainstSchema(value, schema) {
  if (!schema) return null

  const enumErr = schemaEnumError(value, schema)
  if (enumErr) return enumErr

  if (schema.type === 'array') {
    if (!Array.isArray(value)) return { key: 'workflowUi.json.array' }
    for (const item of value) {
      const err = validateAgainstSchema(item, schema.items)
      if (err) return err
    }
    return null
  }

  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { key: 'workflowUi.json.object' }
    }
    if (schema.required) {
      for (const key of schema.required) {
        if (value[key] === undefined || value[key] === null || value[key] === '') {
          return { key: 'workflowUi.json.requiredProperty', params: { key } }
        }
      }
    }
    for (const [key, propSchema] of Object.entries(schema.properties || {})) {
      if (value[key] !== undefined) {
        const err = validateAgainstSchema(value[key], propSchema)
        if (err) return err
      }
    }
    if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
      for (const [key, nested] of Object.entries(value)) {
        if (schema.properties?.[key]) continue
        const err = validateAgainstSchema(nested, schema.additionalProperties)
        if (err) return err
      }
    }
    return null
  }

  return schemaPrimitiveError(value, schema)
}

export function jsonFieldSyncSchemaError(parsed, fieldKey) {
  if (parsed == null || !fieldKey) return null
  return validateAgainstSchema(parsed, FIELD_SCHEMAS[fieldKey])
}

export function jsonFieldKeyFromPath(path) {
  const prefix = 'internal://node-field/'
  return path?.startsWith(prefix) ? path.slice(prefix.length) : null
}

export function evaluateJsonFieldDraft(text, validateArray, schemaMarkers) {
  if (!text || !text.trim()) return { error: null, parsed: null }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return { error: { key: 'workflowUi.editor.invalidJson' }, parsed: null }
  }
  const typeError = jsonFieldTypeError(parsed, validateArray)
  if (typeError) return { error: typeError, parsed: null }
  if (jsonFieldHasSchemaError(schemaMarkers)) {
    return { error: jsonFieldSchemaErrorMessage(schemaMarkers), parsed: null }
  }
  return { error: null, parsed }
}

export function evaluateJsonFieldCommit(text, validateArray, schemaMarkers, fieldKey) {
  const result = evaluateJsonFieldDraft(text, validateArray, schemaMarkers)
  if (result.error) return result
  const syncErr = jsonFieldSyncSchemaError(result.parsed, fieldKey)
  if (syncErr) return { error: syncErr, parsed: null }
  return result
}

function MonacoJsonField({
  value, onChange, disabled, path, validateArray, onBeforeMount, onErrorChange,
}) {
  const t = useTranslation()
  const fieldKey = jsonFieldKeyFromPath(path)
  const serialized = value == null ? '' : JSON.stringify(value, null, 2)
  const [fieldError, setFieldError] = useState(null)
  const fieldErrorText = translateJsonFieldError(t, fieldError)
  const [expanded, setExpanded] = useState(false)
  const draftRef = useRef(serialized)

  // Ref for onErrorChange: parent passes an inline callback whose setState makes a
  // new object each render — taking it as a dep loops forever (PluginsCard pattern).
  const onErrorChangeRef = useRef(onErrorChange)
  useEffect(() => {
    onErrorChangeRef.current = onErrorChange
  })
  useEffect(() => {
    onErrorChangeRef.current?.(fieldErrorText)
  }, [fieldErrorText])
  // Clear sticky Save gate when this editor unmounts (e.g. Advanced collapse)
  useEffect(() => () => onErrorChangeRef.current?.(null), [])

  const handleEditorChange = (text) => {
    const next = text ?? ''
    draftRef.current = next
    if (!next.trim()) {
      setFieldError(null)
      onChange(null)
      return
    }
    const { error, parsed } = evaluateJsonFieldCommit(next, validateArray, [], fieldKey)
    setFieldError(error)
    if (!error) onChange(parsed)
  }

  const handleValidate = (markers) => {
    // PluginsCard: onValidate only drives schema error / Save gate — never parent write
    // (async markers after a sibling-field edit would otherwise overwrite the whole form).
    const text = draftRef.current
    if (!text.trim()) {
      setFieldError(null)
      return
    }
    const { error } = evaluateJsonFieldCommit(text, validateArray, markers, fieldKey)
    setFieldError(error)
  }

  const editorHeight = expanded ? MONACO_JSON_FIELD_HEIGHT.expanded : MONACO_JSON_FIELD_HEIGHT.collapsed

  return (
    <div className={disabled ? 'opacity-50 pointer-events-none' : ''}>
      <div className="mb-1 flex justify-end">
        <button
          type="button"
          onClick={() => setExpanded(prev => !prev)}
          disabled={disabled}
          className="text-xs text-ash hover:text-ink disabled:opacity-50"
        >
          {expanded ? t('workflowUi.node.collapseEditor') : t('workflowUi.node.expandEditor')}
        </button>
      </div>
      <div
        className={`rounded border ${fieldError ? 'border-danger' : 'border-control-line'}`}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <Editor
          height={editorHeight}
          language="json"
          defaultValue={serialized}
          path={path}
          onMount={(_editor, monaco) => onBeforeMount?.(monaco)}
          onChange={handleEditorChange}
          onValidate={handleValidate}
          beforeMount={(monaco) => onBeforeMount?.(monaco)}
          options={{
            minimap: { enabled: false },
            fontSize: 12,
            lineNumbers: 'off',
            wordWrap: 'on',
            scrollBeyondLastLine: false,
            automaticLayout: true,
            readOnly: disabled,
            folding: false,
            glyphMargin: false,
            lineDecorationsWidth: 4,
            lineNumbersMinChars: 0,
            tabSize: 2,
            insertSpaces: true,
            fixedOverflowWidgets: true,
          }}
        />
      </div>
      {fieldError && (
        <div className="mt-1.5 rounded border border-danger-line bg-danger-soft p-2 text-xs text-danger">
          {fieldErrorText}
        </div>
      )}
    </div>
  )
}

export default function NodeConfigPanel({
  node,
  agents,
  a2aServers,
  allNodes,
  workflowDefaultReads,
  workflowDefaultMode,
  workflowExecutionMode = 'dynamic',
  panelWidth = PANEL_WIDTH_DEFAULT,
  onPanelWidthChange,
  onUpdate,
  onClose,
  onSwitchToJson,
  onJsonFieldErrorChange,
}) {


  const t = useTranslation()
  const [form, setForm] = useState({})
  const [readsModeOverride, setReadsModeOverride] = useState(null)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [formNodeId, setFormNodeId] = useState(null)
  const [jsonFieldErrors, setJsonFieldErrors] = useState({})
  const resizeRef = useRef(null)

  const onPanelWidthChangeRef = useRef(onPanelWidthChange)
  useEffect(() => {
    onPanelWidthChangeRef.current = onPanelWidthChange
  }, [onPanelWidthChange])

  const startPanelResize = (e) => {
    if (!onPanelWidthChangeRef.current) return
    e.preventDefault()
    e.stopPropagation()
    const handle = resizeRef.current
    if (!handle) return
    const startX = e.clientX
    const startW = panelWidth
    handle.setPointerCapture(e.pointerId)
    const prevUserSelect = document.body.style.userSelect
    document.body.style.userSelect = 'none'

    const onMove = (ev) => {
      // Handle sits on the left edge: clientX down widens (startW + (startX - clientX)).
      onPanelWidthChangeRef.current(clampPanelWidth(startW + (startX - ev.clientX)))
    }
    const onUp = (ev) => {
      try { handle.releasePointerCapture(ev.pointerId) } catch { /* already released */ }
      handle.removeEventListener('pointermove', onMove)
      handle.removeEventListener('pointerup', onUp)
      handle.removeEventListener('pointercancel', onUp)
      document.body.style.userSelect = prevUserSelect
    }
    handle.addEventListener('pointermove', onMove)
    handle.addEventListener('pointerup', onUp)
    handle.addEventListener('pointercancel', onUp)
  }

  const reportJsonFieldError = (field) => (error) => {
    setJsonFieldErrors(prev => (prev[field] === error ? prev : { ...prev, [field]: error }))
  }

  const onJsonFieldErrorChangeRef = useRef(onJsonFieldErrorChange)
  useEffect(() => {
    onJsonFieldErrorChangeRef.current = onJsonFieldErrorChange
  })
  useEffect(() => {
    const msgs = Object.values(jsonFieldErrors).filter(Boolean)
    onJsonFieldErrorChangeRef.current?.(msgs.length ? msgs.join('; ') : null)
  }, [jsonFieldErrors])
  useEffect(() => () => onJsonFieldErrorChangeRef.current?.(null), [])


  const handleMonacoBeforeMount = (monaco) => {
    registerFieldSchemas(monaco, t)
  }


  if (node && formNodeId !== node.id) {
    setFormNodeId(node.id)
    setForm({ ...node.data })
    setReadsModeOverride(null)
    setShowAdvanced(false)
    setJsonFieldErrors({})
  }

  useEffect(() => {
    if (!node) return

    const reads = normalizeContractKeyList(form.reads)
    if (!reads.includes(WORKFLOW_DEFAULT_READS_TOKEN)) return

    const mode = getSelectableReadsMode(
      'default_extra',
      workflowDefaultReads,
      workflowDefaultMode,
    )
    if (mode === 'default_extra') return

    const extraReads = reads.filter(
      key => key !== WORKFLOW_DEFAULT_READS_TOKEN && key !== FULL_CONTEXT_READS_TOKEN
    )
    const updated = { ...form }
    if (mode === 'inherit') {
      delete updated.reads
    } else if (mode === 'full') {
      updated.reads = [FULL_CONTEXT_READS_TOKEN]
    } else {
      updated.reads = extraReads
    }

    setReadsModeOverride(mode)
    setForm(updated)
    onUpdate(node.id, updated)
  }, [workflowDefaultMode, workflowDefaultReads])

  if (!node) return null

  const nodeType = node.data?.nodeType || node.type
  const fields = NODE_TYPE_FIELDS[nodeType] || []

  const handleChange = (field, value) => {
    const updated = { ...form, [field]: value }
    setForm(updated)
    onUpdate(node.id, updated)
  }

  // Phase Label doubles as the canvas title (Label was merged into it) —
  // keep data.label in sync so every node renderer stays label-driven.
  const handlePhaseLabelChange = (value) => {
    const updated = { ...form, phase_label: value, label: value }
    setForm(updated)
    onUpdate(node.id, updated)
  }

  const handleKeyListChange = (field, value) => {
    handleChange(field, normalizeContractKeyList(value))
  }

  const handleReadsModeChange = (requestedMode) => {
    const mode = getSelectableReadsMode(
      requestedMode,
      workflowDefaultReads,
      workflowDefaultMode,
    )
    setReadsModeOverride(mode)
    const currentKeys = normalizeContractKeyList(form.reads)
      .filter(key => key !== FULL_CONTEXT_READS_TOKEN && key !== WORKFLOW_DEFAULT_READS_TOKEN)
    if (mode === 'inherit') {
      handleChange('reads', undefined)
    } else if (mode === 'none') {
      handleKeyListChange('reads', [])
    } else if (mode === 'full') {
      handleKeyListChange('reads', [FULL_CONTEXT_READS_TOKEN])
    } else if (mode === 'default_extra') {
      handleKeyListChange('reads', [
        WORKFLOW_DEFAULT_READS_TOKEN,
        ...withoutKeys(currentKeys, workflowDefaultReads || []),
      ])
    } else {
      handleKeyListChange('reads', currentKeys)
    }
  }

  const handleReadsKeysChange = (values) => {
    const readsMode = getSelectableReadsMode(
      readsModeOverride ?? getReadsMode(form),
      workflowDefaultReads,
      workflowDefaultMode,
    )
    if (readsMode === 'default_extra') {
      handleKeyListChange('reads', [
        WORKFLOW_DEFAULT_READS_TOKEN,
        ...withoutKeys(values, workflowDefaultReads || []),
      ])
      return
    }
    handleKeyListChange('reads', values)
  }

  const handleMaxRetriesChange = (value) => {
    if (value === '') {
      handleChange('max_retries', undefined)
      return
    }
    const parsed = Number(value)
    if (Number.isInteger(parsed)) {
      handleChange('max_retries', parsed)
    }
  }

  const handleMaxRejectRetriesChange = (value) => {
    if (value === '') {
      handleChange('max_reject_retries', undefined)
      return
    }
    const parsed = Number(value)
    if (Number.isInteger(parsed)) {
      handleChange('max_reject_retries', parsed)
    }
  }

  const directAgentOptions = []
  const seenDirectAgentIds = new Set()

  for (const agent of (agents || [])) {
    const agentId = agent.id || agent._id || agent.agent_id
    if (agentId && !seenDirectAgentIds.has(agentId)) {
      seenDirectAgentIds.add(agentId)
      directAgentOptions.push({
        value: agentId,
        label: agent.name ? `${agentId} (${maskBrand(agent.name)})` : agentId,
      })
    }
  }

  const selectedAgent = (agents || []).find(a => {
    const agentId = a.id || a._id || a.agent_id
    if (form.agent_selection === 'direct') {
      return agentId === form.agent_type
    }
    return (a.type || agentId) === form.agent_type
  })
  const selectedAgentPhases = Array.isArray(selectedAgent?.allowed_phases) ? selectedAgent.allowed_phases : []
  const effectivePhaseLabel = normalizePhaseValue(form.phase_label)
  const nodeValidationIssues = getNodeValidationIssues({ ...form, nodeType }, node.id, t)
  const issuesFor = (field) => issuesForField(nodeValidationIssues, field)
  const renderedErrorFields = new Set([
    'task_type', 'description', 'agent_type', 'phase_label', 'reads', 'writes', 'max_retries',
    'operation', 'server', 'binding',
    'items_from', 'item_key', 'batch_size', 'concurrency', 'max_item_attempts', 'item_checks',
  ])
  const unanchoredIssues = nodeValidationIssues.filter(
    issue => !(issue.fields || []).some(field => renderedErrorFields.has(field))
  )
  const PANEL_INTERNAL_KEYS = new Set(['nodeType', 'label'])
  const controlledByPanel = new Set([
    ...fields,
    ...(nodeType === 'a2a_agent' ? ['server_id', 'reads', 'writes', 'a2a_poll_interval_seconds', 'a2a_task_timeout_seconds'] : []),
    ...(nodeType === 'tool' ? TOOL_NODE_FORM_FIELDS : []),
    ...(nodeType === 'map' ? MAP_NODE_FORM_FIELDS : []),
  ])
  const hiddenFields = Object.keys(form).filter(k => {
    if (controlledByPanel.has(k) || PANEL_INTERNAL_KEYS.has(k)) return false
    const v = form[k]
    return v != null && v !== '' && !(Array.isArray(v) && v.length === 0)
  })
  const readsValues = normalizeContractKeyList(form.reads)
  const writesValues = normalizeContractKeyList(form.writes)
  const writesUnset = !hasField(form, 'writes')
  const rawReadsMode = readsModeOverride ?? getReadsMode(form)
  const workflowDefaultsCanBeExtended =
    getWorkflowDefaultReadState(workflowDefaultReads, workflowDefaultMode) === 'concrete'
  const readsMode = getSelectableReadsMode(rawReadsMode, workflowDefaultReads, workflowDefaultMode)
  const readsInputEnabled = readsMode === 'default_extra' || readsMode === 'custom'
  const readsExtraValues = readsValues.filter(
    key => key !== FULL_CONTEXT_READS_TOKEN && key !== WORKFLOW_DEFAULT_READS_TOKEN
  )
  const editableReadsValues = !readsInputEnabled
    ? []
    : rawReadsMode === 'default_extra'
      ? withoutKeys(readsExtraValues, workflowDefaultReads || [])
      : readsValues
  const readSuggestions = readsMode === 'default_extra'
    ? withoutKeys(READ_KEY_SUGGESTIONS, workflowDefaultReads || [])
    : READ_KEY_SUGGESTIONS
  const readsForDescription = rawReadsMode === 'default_extra' && readsMode === 'custom'
    ? readsExtraValues
    : readsValues
  const effectiveReadsDetails = getEffectiveReadsDetails(
    readsMode,
    readsForDescription,
    workflowDefaultReads,
    t,
  )
  const isDirectOverride =
    form.agent_selection === 'direct' &&
    !!form.agent_type &&
    !!effectivePhaseLabel &&
    selectedAgentPhases.length > 0 &&
    !selectedAgentPhases.some(phase => normalizePhaseValue(phase) === effectivePhaseLabel)

  const isPhase = nodeType === 'phase'
  const isDirect = form.agent_selection === 'direct'
  const selectedAgentName = selectedAgent?.name || form.agent_type || ''

  // Legacy/imported phase nodes keep their name in `label`, not `phase_label`;
  // seed from it so the field isn't misleadingly blank (the canvas already shows
  // the name) and an edit preserves it. Skip label===id so a new node's auto-id
  // never seeds the field. Note: this only sets the displayed value — form.phase_label
  // stays empty until an edit, so workflow_serializer's keepLegacyPhaseName still holds.
  const phaseLabelValue =
    form.phase_label || (form.label && form.label !== node.id ? form.label : '')

  // "Agent default" writes: what actually happens if this node declares nothing.
  const agentDefaultWriteHint = (() => {
    if (!isDirect) return t('workflowUi.node.auctionWriteHint')
    if (!selectedAgent) return t('workflowUi.node.directWriteHint')
    return selectedAgent.output_save_key
      ? t('workflowUi.node.agentWriteKey', { agent: selectedAgentName, key: selectedAgent.output_save_key })
      : t('workflowUi.node.noAgentWriteKey', { agent: selectedAgentName })
  })()

  // Delegation is a 3-key chain (node switch + agent has the tool + agent has
  // a hire-list). The runtime hides the tool silently when a link is missing —
  // surface the dead link here instead.
  const delegationStatus = (() => {
    if (!isDirect) {
      return { tone: 'info', text: t('workflowUi.node.auctionDelegation') }
    }
    if (!selectedAgent) {
      return { tone: 'info', text: t('workflowUi.node.directDelegation') }
    }
    const tools = selectedAgent.allowed_tools || []
    if (!tools.includes('delegate_to_agent')) {
      return { tone: 'warn', text: t('workflowUi.node.noDelegateTool', { agent: selectedAgentName }) }
    }
    const targets = (selectedAgent.allowed_delegation_targets || [])
      .map(t => String(t || '').trim())
      .filter(Boolean)
    if (targets.length === 0) {
      return { tone: 'warn', text: t('workflowUi.node.noDelegateTargets', { agent: selectedAgentName }) }
    }
    if (targets.includes('*')) {
      return { tone: 'ok', text: t('workflowUi.node.allDelegateTargets', { agent: selectedAgentName }) }
    }
    return { tone: 'ok', text: t('workflowUi.node.delegateTargets', { agent: selectedAgentName, targets: targets.join(', ') }) }
  })()

  // The task_type/description either-or issue renders under Description
  // (always visible) — only task_type-specific issues belong in Advanced.
  const taskTypeOnlyIssues = issuesFor('task_type').filter(
    issue => !(issue.fields || []).includes('description')
  )
  const advancedIssues = [...taskTypeOnlyIssues, ...issuesFor('max_retries')]
  // PluginsCard: keep section open while its JSON field still has an error
  const advancedJsonError = Boolean(jsonFieldErrors.output_schema || jsonFieldErrors.reviewers)
  const advancedOpen = showAdvanced || advancedIssues.length > 0 || advancedJsonError

  const widthPx = clampPanelWidth(panelWidth)

  return (
    <div
      className="relative flex h-full w-full shrink-0 flex-col overflow-hidden border-t border-hairline bg-paper max-lg:h-auto lg:w-[var(--node-panel-width)] lg:border-l lg:border-t-0"
      style={{ '--node-panel-width': `${widthPx}px` }}
    >
      {onPanelWidthChange && (
        <div
          ref={resizeRef}
          role="separator"
          aria-orientation="vertical"
          aria-label={t('workflowUi.node.resize')}
          aria-valuemin={PANEL_WIDTH_MIN}
          aria-valuemax={PANEL_WIDTH_MAX}
          aria-valuenow={widthPx}
          onPointerDown={startPanelResize}
          className="absolute bottom-0 left-0 top-0 z-10 -ml-0.5 hidden w-1.5 cursor-col-resize hover:bg-ink/10 active:bg-ink/15 lg:block"
        />
      )}
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-hairline">
        <div>
          <h3 className="text-sm font-semibold text-ink">{t('workflowUi.node.properties')}</h3>
          <span className="text-xs text-ash capitalize">{t(`workflowUi.node.type.${nodeType}`, { defaultValue: nodeType })}</span>
        </div>
        <button
          onClick={onClose}
          aria-label={t('common.close')}
          className="p-1 text-ash hover:text-ink rounded"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Fields */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
        {/* ID (read-only; for phase nodes it lives under Advanced) */}
        {!isPhase && (
          <div>
            <label className="block text-xs font-medium text-ash mb-1">{t('workflowUi.node.id')}</label>
            <input
              type="text"
              value={node.id}
              readOnly
              className="w-full px-2 py-1.5 bg-mist-soft border border-control-line rounded text-sm text-ash cursor-not-allowed"
            />
          </div>
        )}

        {fields.includes('label') && (
          <div>
            <label className="block text-xs font-medium text-ash mb-1">{t('workflowUi.node.label')}</label>
            <input
              type="text"
              value={form.label || ''}
              onChange={(e) => handleChange('label', e.target.value)}
              className="w-full px-2 py-1.5 bg-paper border border-control-line rounded text-sm text-ink disabled:bg-mist-soft disabled:text-ash"
              placeholder={t('workflowUi.node.displayLabel')}
            />
          </div>
        )}

        {fields.includes('phase_label') && (
          <div>
            <FieldLabel text={t('workflowUi.node.phaseLabel')} hint={t('workflowUi.node.hint.phase_label')} />
            <input
              type="text"
              value={phaseLabelValue}
              onChange={(e) => handlePhaseLabelChange(e.target.value)}
              className={inputClass(issuesFor('phase_label'))}
              placeholder={t('workflowUi.node.phasePlaceholder')}
            />
            <FieldErrors issues={issuesFor('phase_label')} />
          </div>
        )}

        {fields.includes('description') && (
          <div>
            <FieldLabel text={t('workflowUi.node.description')} hint={t('workflowUi.node.hint.description')} />
            <textarea
              value={form.description || ''}
              onChange={(e) => handleChange('description', e.target.value)}
              rows={DESCRIPTION_ROWS_DEFAULT}
              className={`${inputClass(issuesFor('description'))} min-h-[8.5rem] resize-y`}
              placeholder={isPhase ? t('workflowUi.node.phaseDescription') : t('workflowUi.node.nodeDescription')}
            />
            {/* The task_type/description either-or rule anchors to both fields;
                show it here (always visible) and not under Task Type, which sits
                inside the collapsed Advanced section. */}
            <FieldErrors issues={issuesFor('description')} />
          </div>
        )}

        {fields.includes('interaction_schema') && (
          <div>
            <FieldLabel text={t('workflowUi.node.interactionSchema')} hint={t('workflowUi.node.hint.interaction_schema')} />
            <MonacoJsonField
              key={node.id + '-interaction_schema'}
              value={form.interaction_schema}
              onChange={(val) => handleChange('interaction_schema', val)}
              path="internal://node-field/interaction_schema"
              onBeforeMount={handleMonacoBeforeMount}
              onErrorChange={reportJsonFieldError('interaction_schema')}
            />
          </div>
        )}

        {nodeType === 'a2a_agent' && (
          <A2aNodeFields
            form={form}
            servers={a2aServers}
            contextKeyOptions={collectContextKeyOptions(allNodes, node.id, t)}
            onChange={handleChange}
            validationIssues={nodeValidationIssues}
          />
        )}

        {nodeType === 'tool' && (
          <ToolNodeFields
            form={form}
            onChange={handleChange}
            validationIssues={nodeValidationIssues}
          />
        )}

        {nodeType === 'map' && (
          <MapNodeFields
            form={form}
            onChange={handleChange}
            validationIssues={nodeValidationIssues}
            itemChecksEditor={
              <MonacoJsonField
                key={node.id + '-item_checks'}
                value={form.item_checks}
                onChange={(val) => handleChange('item_checks', val)}
                path="internal://node-field/item_checks"
                validateArray
                onBeforeMount={handleMonacoBeforeMount}
                onErrorChange={reportJsonFieldError('item_checks')}
              />
            }
          />
        )}

        {nodeType === 'validator' && (
          <>
            <div>
              <FieldLabel text={t('workflowUi.node.checks')} hint={t('workflowUi.node.hint.checks')} />
              <MonacoJsonField
                key={node.id + '-checks'}
                value={form.checks}
                onChange={(val) => handleChange('checks', val)}
                path="internal://node-field/checks"
                validateArray
                onBeforeMount={handleMonacoBeforeMount}
                onErrorChange={reportJsonFieldError('checks')}
              />
            </div>
            <div>
              <FieldLabel text={t('workflowUi.node.rejectRetries')} hint={t('workflowUi.node.hint.max_reject_retries')} />
              <input
                type="number"
                min="0"
                max="10"
                step="1"
                value={form.max_reject_retries ?? ''}
                onChange={(e) => handleMaxRejectRetriesChange(e.target.value)}
                className="w-full px-2 py-1.5 bg-paper border border-control-line rounded text-sm text-ink disabled:bg-mist-soft disabled:text-ash"
                placeholder={t('workflowUi.node.noLimit')}
              />
            </div>
          </>
        )}

        {fields.includes('agent_selection') && (
          <div>
            <FieldLabel text={t('workflowUi.node.selection')} hint={t('workflowUi.node.hint.agent_selection')} />
            <select
              value={form.agent_selection || 'auction'}
              onChange={(e) => handleChange('agent_selection', e.target.value)}
              className="w-full px-2 py-1.5 bg-paper border border-control-line rounded text-sm text-ink disabled:bg-mist-soft disabled:text-ash"
            >
              {AGENT_SELECTION_OPTIONS.map(opt => (
                <option key={opt} value={opt}>{t(`workflowUi.node.selection.${opt}`)}</option>
              ))}
            </select>
          </div>
        )}

        {/* Agent Type only matters for direct selection — the engine ignores
            it in auction mode, so don't render a dead dropdown there. */}
        {fields.includes('agent_type') && isDirect && (
          <div>
            <FieldLabel text={t('workflowUi.node.agentType')} hint={t('workflowUi.node.hint.agent_type')} />
            <select
              value={form.agent_type || ''}
              onChange={(e) => handleChange('agent_type', e.target.value)}
              className={inputClass(issuesFor('agent_type'))}
            >
              <option value="">{t('workflowUi.node.selectAgent')}</option>
              {directAgentOptions.map(option => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
            <Link
              to="/configurations/agents"
              target="_blank"
              className="inline-flex items-center gap-1 mt-1.5 text-xs text-info hover:text-info/80 transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
              {t('workflowUi.node.manageAgents')}
            </Link>
            {isDirectOverride && (
              <div className="mt-2 p-2 bg-warning-soft border border-warning-line rounded text-xs text-warning">
                {t('workflowUi.node.directOverride', { agent: form.agent_type, phases: maskBrand(selectedAgentPhases.join(', ')), phase: maskBrand(effectivePhaseLabel) })}
              </div>
            )}
            <FieldErrors issues={issuesFor('agent_type')} />
          </div>
        )}

        {fields.includes('reads') && (
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <label className="block text-xs font-medium text-ash">{t('workflowUi.node.reads')}</label>
                <p className="text-xs text-ash">
                  {t('workflowUi.node.readsHelp')}
                </p>
              </div>
              <div className="group relative shrink-0">
                <button
                  type="button"
                  className="rounded border border-hairline bg-canvas px-1.5 py-0.5 text-xs font-medium text-ink hover:border-ink hover:bg-mist-soft"
                >
                  {t('workflowUi.node.effective', { setting: effectiveReadsDetails.badge })}
                </button>
                <div className="pointer-events-none absolute right-0 top-full z-50 mt-1 hidden w-64 rounded-md border border-hairline bg-paper p-2 shadow-xl group-hover:block group-focus-within:block">
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-info">
                    {t('workflowUi.node.effectiveReads')}
                  </div>
                  {effectiveReadsDetails.keys.length > 0 ? (
                    <div className="flex max-h-36 flex-wrap gap-1 overflow-y-auto">
                      {effectiveReadsDetails.keys.map(key => (
                        <span
                          key={key}
                          className="rounded border border-info-line bg-info-soft px-1.5 py-0.5 text-xs text-info"
                        >
                          {key}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-ink">{effectiveReadsDetails.text}</div>
                  )}
                </div>
              </div>
            </div>
            <select
              value={readsMode}
              onChange={(e) => handleReadsModeChange(e.target.value)}
              className="w-full px-2 py-1.5 bg-paper border border-control-line rounded text-sm text-ink disabled:bg-mist-soft disabled:text-ash"
            >
              <option value="inherit">{t('workflowUi.node.inheritReads')}</option>
              {workflowDefaultsCanBeExtended && (
                <option value="default_extra">{t('workflowUi.node.extendReads')}</option>
              )}
              <option value="custom">{t('workflowUi.node.customReads')}</option>
              <option value="full">{t('workflowUi.node.fullContext')}</option>
              <option value="none">{t('workflowUi.node.noContext')}</option>
            </select>
            {readsInputEnabled && (
              <ChipInput
                values={editableReadsValues}
                onChange={handleReadsKeysChange}
                suggestions={readSuggestions}
                placeholder={t('workflowUi.node.contextKeys')}
              />
            )}
            <FieldErrors issues={issuesFor('reads')} />
          </div>
        )}

        {fields.includes('writes') && (
          <div className="space-y-2">
            <FieldLabel text={t('workflowUi.node.writes')} hint={t('workflowUi.node.hint.writes')} />
            <div className="flex flex-wrap gap-1.5">
              <ModeButton
                active={writesUnset}
                onClick={() => handleChange('writes', undefined)}
              >
                {t('workflowUi.node.agentDefault')}
              </ModeButton>
              <ModeButton
                active={!writesUnset && writesValues.length === 0}
                onClick={() => handleKeyListChange('writes', [])}
              >
                {t('workflowUi.node.none')}
              </ModeButton>
            </div>
            {writesUnset && (
              <p className="text-xs text-ash">
                {t('workflowUi.node.effective', { setting: maskBrand(agentDefaultWriteHint) })}
              </p>
            )}
            {!writesUnset && writesValues.length === 0 && (
              <p className="text-xs text-ash">
                {t('workflowUi.node.nothingSaved')}
              </p>
            )}
            <ChipInput
              values={writesValues}
              onChange={(values) => handleKeyListChange('writes', values)}
              suggestions={WRITE_KEY_SUGGESTIONS}
              placeholder={t('workflowUi.node.writeKeys')}
            />
            {writesValues.length > 1 && (
              <div className="p-2 bg-warning-soft border border-warning-line rounded text-xs text-warning">
                {t('workflowUi.node.multiWriteHelp')}
              </div>
            )}
            <FieldErrors issues={issuesFor('writes')} />
          </div>
        )}

        {isPhase && (
          <div className="border-t border-hairline pt-3">
            <button
              type="button"
              onClick={() => setShowAdvanced(v => !v)}
              className="flex w-full items-center gap-1.5 text-xs font-medium text-ash hover:text-ink transition-colors"
            >
              {advancedOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              {t('workflowUi.node.advanced')}
            </button>
            {advancedOpen && (
              <div className="mt-3 space-y-4">
                <div>
                  <FieldLabel text={t('workflowUi.node.id')} hint={t('workflowUi.node.hint.node_id')} />
                  <input
                    type="text"
                    value={node.id}
                    readOnly
                    className="w-full px-2 py-1.5 bg-mist-soft border border-control-line rounded text-sm text-ash cursor-not-allowed"
                  />
                </div>

                {fields.includes('task_type') && (
                  <div>
                    <FieldLabel text={t('workflowUi.node.taskType')} hint={t('workflowUi.node.hint.task_type')} />
                    <input
                      type="text"
                      value={form.task_type || ''}
                      onChange={(e) => handleChange('task_type', e.target.value)}
                      className={inputClass(issuesFor('task_type'))}
                      placeholder={`Defaults to node id (${node.id})`}
                    />
                    <FieldErrors issues={taskTypeOnlyIssues} />
                  </div>
                )}

                {fields.includes('can_delegate') && (
                  <div className="p-2.5 bg-mist-soft border border-hairline rounded">
                    <label className="flex items-start gap-2 text-sm text-ink">
                      <input
                        type="checkbox"
                        checked={form.can_delegate === true}
                        onChange={(e) => handleChange('can_delegate', e.target.checked)}
                        disabled={workflowExecutionMode === 'static'}
                        className="mt-0.5 rounded border-hairline bg-paper text-info focus:ring-ink disabled:opacity-50"
                      />
                      <span>
                        <span className="block font-medium">{t('workflowUi.node.canDelegate')}</span>
                        <span className="block mt-0.5 text-xs text-ash">
                          {workflowExecutionMode === 'static'
                            ? t('workflowUi.node.staticNoDelegation')
                            : t('workflowUi.node.hint.can_delegate')}
                        </span>
                      </span>
                    </label>
                    {form.can_delegate === true && (
                      <div
                        className={`mt-2 rounded border p-2 text-xs ${
                          delegationStatus.tone === 'warn'
                            ? 'border-warning-line bg-warning-soft text-warning'
                            : delegationStatus.tone === 'ok'
                              ? 'border-success-line bg-success-soft text-success'
                              : 'border-hairline bg-mist-soft text-graphite'
                        }`}
                      >
                        {maskBrand(delegationStatus.text)}
                        {delegationStatus.tone === 'warn' && (
                          <Link
                            to="/configurations/agents"
                            target="_blank"
                            className="mt-1 flex items-center gap-1 text-info hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                            {t('workflowUi.node.openAgent')}
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {fields.includes('max_retries') && (
                  <div>
                    <FieldLabel text={t('workflowUi.node.maxRetries')} hint={t('workflowUi.node.hint.max_retries')} />
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="1"
                      value={form.max_retries ?? ''}
                      onChange={(e) => handleMaxRetriesChange(e.target.value)}
                      className={inputClass(issuesFor('max_retries'))}
                      placeholder="3"
                    />
                    <FieldErrors issues={issuesFor('max_retries')} />
                  </div>
                )}

                {fields.includes('output_schema') && (
                  <div>
                    <FieldLabel text={t('workflowUi.node.outputSchema')} hint={t('workflowUi.node.hint.output_schema')} />
                    <MonacoJsonField
                      key={node.id + '-output_schema'}
                      value={form.output_schema}
                      onChange={(val) => handleChange('output_schema', val)}
                      path="internal://node-field/output_schema"
                      onBeforeMount={handleMonacoBeforeMount}
                      onErrorChange={reportJsonFieldError('output_schema')}
                    />
                  </div>
                )}

                {fields.includes('reviewers') && (
                  <div>
                    <FieldLabel text={t('workflowUi.node.reviewers')} hint={t('workflowUi.node.hint.reviewers')} />
                    <MonacoJsonField
                      key={node.id + '-reviewers'}
                      value={form.reviewers}
                      onChange={(val) => handleChange('reviewers', val)}
                      path="internal://node-field/reviewers"
                      onBeforeMount={handleMonacoBeforeMount}
                      onErrorChange={reportJsonFieldError('reviewers')}
                    />
                  </div>
                )}
          </div>
            )}
          </div>
        )}

        {hiddenFields.length > 0 && (
          <div className="rounded border border-hairline bg-mist-soft px-3 py-2 text-xs text-ash">
            <span className="font-medium text-graphite">{t('workflowUi.node.otherFields')} </span>
            {hiddenFields.map((k, i) => (
              <span key={k}>
                <span className="font-mono text-info">{k}</span>
                {i < hiddenFields.length - 1 && <span>, </span>}
              </span>
            ))}
            {onSwitchToJson ? (
              <button
                type="button"
                onClick={onSwitchToJson}
                className="ml-1.5 underline text-info hover:decoration-2"
              >
                {t('workflowUi.node.viewJson')}
              </button>
            ) : (
              <span className="ml-1">{t('workflowUi.node.switchJson')}</span>
            )}
          </div>
        )}

        {/* Rules whose field is not rendered for this node type still surface. */}
        <FieldErrors issues={unanchoredIssues} />
      </div>
    </div>
  )
}
