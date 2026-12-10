import { useFlowLabels } from '../../localization/useFlowLabels'
import { useTranslation } from '../../localization/useTranslation'
import { useErrorMessage } from '../../localization/useErrorMessage'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ReactFlow, Background, Controls, MiniMap } from '@xyflow/react'
import '../../theme/reactFlow.css'
import { paletteCss } from '../../theme/palette'
import { apiJson } from '../../utils_api'
import AgentInvocationInspector from '../AgentInvocationInspector'
import TraceNode from './TraceNode'
import TraceDetailsPanel from './TraceDetailsPanel'
import { findTraceMatches, formatInvocation, layoutTraceNodes, searchViewportZoom, TRACE_LEGEND, traceEdgeView, traceGraphForView, traceProjectChanged, traceRefreshDelay, traceRefreshKey } from './traceViewModel'
import { maskBrand, maskBrandJson } from '../../utils/brand'

const nodeTypes = { trace: TraceNode }
const minimapNodeColor = node => paletteCss[`trace-${node.data?.palette}`] || paletteCss['trace-slate']
const TRACE_FILTERS = [
  ['agents', 'shell.agents'], ['llm', 'projectsUi.traceTab.llm'], ['tools', 'shell.tools'], ['checkpoints', 'projectsUi.traceTab.checkpoints'],
]

function defaultViewSettings(mode) {
  return {
    runId: '',
    enabled: { agents: true, llm: mode === 'full', tools: true, checkpoints: mode === 'full' },
    collapsedIds: [],
  }
}

function detailRounds(selected) {
  return (selected?.details?.llm_rounds || []).map(round => ({ callId: round.call_id, turnIndex: round.turn_index }))
}

export default function TraceTab({ projectId, events = [] }) {
  const flowId = useId()
  const flowLabels = useFlowLabels()
  const t = useTranslation()
  const errorMessage = useErrorMessage()
  const { formatNumber } = useLocaleFormat()
  const [trace, setTrace] = useState(null)
  const [requestError, setRequestError] = useState(null)
  const [selected, setSelected] = useState(null)
  const [traceMode, setTraceMode] = useState('full')
  const [viewSettings, setViewSettings] = useState({ full: defaultViewSettings('full'), short: defaultViewSettings('short') })
  const [payloadLoading, setPayloadLoading] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchIndex, setSearchIndex] = useState(0)
  const [measurements, setMeasurements] = useState(() => new Map())
  const requestSequence = useRef(0)
  const activeController = useRef(null)
  const initialLoadStarted = useRef(false)
  const lastRefreshRevision = useRef('')
  const lastTraceRequestAt = useRef(null)
  const previousProjectId = useRef(null)
  const flowInstance = useRef(null)
  const flowContainer = useRef(null)

  const fetchTrace = useCallback((query = '', options = {}) => apiJson(`/projects/${projectId}/execution-trace${query}`, options), [projectId])

  const loadTrace = useCallback(async ({ initial = false, revision = '' } = {}) => {
    activeController.current?.abort()
    const controller = new AbortController()
    activeController.current = controller
    lastTraceRequestAt.current = Date.now()
    const sequence = ++requestSequence.current
    try {
      const result = await fetchTrace('', { signal: controller.signal })
      if (sequence !== requestSequence.current) return
      setTrace(result)
      setSelected(current => {
        if (!current) return current
        return result.nodes?.find(node => node.id === current.id) || null
      })
      setRequestError(null)
      if (revision) lastRefreshRevision.current = revision
    } catch (error) {
      if (error?.name === 'AbortError' || sequence !== requestSequence.current) return
      if (initial) {
        setTrace({ nodes: [], edges: [], stats: {} })
      }
      setRequestError(error)
    }
  }, [fetchTrace])

  const liveRevision = useMemo(() => traceRefreshKey(events), [events])

  useEffect(() => {
    if (!traceProjectChanged(previousProjectId.current, projectId)) {
      previousProjectId.current = projectId
      return
    }

    previousProjectId.current = projectId
    activeController.current?.abort()
    requestSequence.current += 1
    initialLoadStarted.current = false
    lastRefreshRevision.current = ''
    lastTraceRequestAt.current = null
    setTrace(null)
    setMeasurements(new Map())
    setSelected(null)
    setRequestError(null)
    setPayloadLoading(false)
    setSearchQuery('')
    setSearchIndex(0)
    setTraceMode('full')
    setViewSettings(current => ({
      ...current,
      full: { ...defaultViewSettings('full') },
      short: { ...defaultViewSettings('short') },
    }))
  }, [projectId])

  useEffect(() => {
    if (initialLoadStarted.current) return undefined
    initialLoadStarted.current = true
    loadTrace({ initial: true, revision: liveRevision })
    return () => {
      activeController.current?.abort()
      initialLoadStarted.current = false
    }
    // Intentionally initial-load-only: the initialLoadStarted ref guard means
    // adding liveRevision here would re-arm the effect and re-trigger the
    // initial load whenever it changes, not just once at mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadTrace])

  useEffect(() => {
    if (!trace || !liveRevision || liveRevision === lastRefreshRevision.current) return undefined
    const delay = Math.max(350, traceRefreshDelay(lastTraceRequestAt.current))
    const timer = window.setTimeout(() => loadTrace({ revision: liveRevision }), delay)
    return () => window.clearTimeout(timer)
  }, [liveRevision, loadTrace, trace])

  const activeSettings = viewSettings[traceMode]
  const visibleTrace = useMemo(() => traceGraphForView(trace, traceMode, activeSettings), [trace, traceMode, activeSettings])
  const expandedTrace = useMemo(
    () => traceGraphForView(trace, traceMode, { ...activeSettings, collapsedIds: [] }),
    [trace, traceMode, activeSettings],
  )
  const laidOutNodes = useMemo(() => layoutTraceNodes(visibleTrace.nodes), [visibleTrace.nodes])
  const searchMatches = useMemo(
    () => findTraceMatches(laidOutNodes.map(node => node.data.trace), searchQuery),
    [laidOutNodes, searchQuery],
  )
  const activeMatch = searchMatches[searchIndex] || null
  const searchMatchIds = useMemo(() => new Set(searchMatches.map(node => node.id)), [searchMatches])
  const activeMatchId = activeMatch?.id || null
  const measureNodes = useCallback(changes => {
    const measured = changes.filter(change => change.type === 'dimensions' && change.dimensions)
    if (!measured.length) return
    setMeasurements(current => {
      const next = new Map(current)
      for (const { id, dimensions } of measured) next.set(id, dimensions)
      return next
    })
  }, [])
  const visibleNodes = useMemo(() => laidOutNodes.map(node => ({
    ...node,
    measured: measurements.get(node.id),
    data: {
      ...node.data,
      searchMatch: searchMatchIds.has(node.id),
      searchActive: node.id === activeMatchId,
    },
  })), [laidOutNodes, measurements, searchMatchIds, activeMatchId])
  const visibleEdges = useMemo(() => {
    const ids = new Set(laidOutNodes.map(node => node.id))
    return visibleTrace.edges.filter(edge => ids.has(edge.source) && ids.has(edge.target))
      .map(edge => traceEdgeView(edge, t))
  }, [visibleTrace.edges, laidOutNodes, t])
  const rounds = useMemo(() => detailRounds(selected), [selected])
  const firstCallId = rounds[0]?.callId
  const runs = useMemo(() => (trace?.nodes || []).filter(node => node.type === 'run').sort((left, right) => {
    const leftSequence = left.sequence ?? Number.MAX_SAFE_INTEGER
    const rightSequence = right.sequence ?? Number.MAX_SAFE_INTEGER
    return leftSequence - rightSequence || String(left.id).localeCompare(String(right.id))
  }), [trace])
  const collapsibleIds = useMemo(() => {
    const visibleIds = new Set(expandedTrace.nodes.map(node => node.id))
    const parentIds = new Set(expandedTrace.nodes.filter(node => node.parent_id).map(node => node.parent_id))
    return expandedTrace.nodes.filter(node => parentIds.has(node.id) && (!node.parent_id || !visibleIds.has(node.parent_id)))
      .map(node => node.id)
  }, [expandedTrace.nodes])

  const updateSettings = updater => {
    setSelected(null)
    setSearchIndex(0)
    setViewSettings(current => ({ ...current, [traceMode]: updater(current[traceMode]) }))
  }

  const toggleTraceMode = () => {
    setTraceMode(current => current === 'full' ? 'short' : 'full')
    setSelected(null)
    setSearchIndex(0)
  }

  const focusSearchMatch = useCallback(node => {
    if (!node) return
    window.requestAnimationFrame(() => {
      const instance = flowInstance.current
      if (!instance?.setCenter) return
      const nodeView = instance.getNode(node.id)
      const position = nodeView?.positionAbsolute || nodeView?.position || { x: 0, y: 0 }
      const width = flowContainer.current?.clientWidth || 1000
      const height = flowContainer.current?.clientHeight || 600
      const nodeWidth = nodeView?.width || nodeView?.measured?.width || 220
      const nodeHeight = nodeView?.height || nodeView?.measured?.height || 90
      const center = { x: position.x + nodeWidth / 2, y: position.y + nodeHeight / 2 }
      instance.setCenter(center.x, center.y, {
        zoom: searchViewportZoom(width, height, instance.getNodes(), center),
        duration: 300,
      })
    })
  }, [])

  const moveSearch = useCallback(delta => {
    setSelected(null)
    setSearchIndex(current => searchMatches.length
      ? (current + delta + searchMatches.length) % searchMatches.length
      : 0)
  }, [searchMatches.length])

  useEffect(() => {
    setSearchIndex(current => searchMatches.length ? Math.min(current, searchMatches.length - 1) : 0)
  }, [searchMatches.length])

  useEffect(() => {
    if (activeMatch) focusSearchMatch(activeMatch)
  }, [activeMatch, focusSearchMatch])

  const loadSelectedPayload = async () => {
    if (!selected?.details?.payload_available) return
    setPayloadLoading(true)
    try {
      const fresh = await fetchTrace(`?include_payloads=true&payload_node_id=${encodeURIComponent(selected.id)}`)
      const updated = fresh.nodes?.find(node => node.id === selected.id)
      if (updated) setSelected(updated)
    } catch (error) {
      setRequestError(error)
    } finally {
      setPayloadLoading(false)
    }
  }

  if (!trace) return <div className="p-6 text-ash">{t('projectsUi.traceTab.loadingTrace')}</div>

  return <div className="relative h-[calc(100vh-250px)] min-h-[560px] bg-canvas rounded-lg border border-hairline flex flex-col overflow-hidden">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 border-b border-hairline text-xs text-ink">
      <button className={`px-2 py-1 rounded ${traceMode === 'short' ? 'bg-ink text-ink-fg hover:bg-ink-hover' : 'bg-paper border border-control-line hover:bg-mist-soft'}`} onClick={toggleTraceMode}>{traceMode === 'short' ? t('projectsUi.traceTab.fullTrace') : t('projectsUi.traceTab.shortTrace')}</button>
      <div className="relative flex min-w-0 max-w-full items-center gap-1" role="search">
        <input aria-label={t('projectsUi.traceTab.searchTraceNodes')} placeholder={t('projectsUi.traceTab.searchTraceNodes')} value={searchQuery} onChange={event => { setSelected(null); setSearchQuery(event.target.value); setSearchIndex(0) }} onKeyDown={event => {
          if (event.key === 'Enter') { event.preventDefault(); moveSearch(event.shiftKey ? -1 : 1) }
        }} className="w-52 min-w-0 rounded border border-control-line bg-paper px-2 py-1 text-xs text-ink placeholder:text-ash" />
        {searchQuery.trim() && <div className="flex items-center gap-1">
          <span className="min-w-10 text-center text-xs text-ash">{formatNumber(searchMatches.length ? searchIndex + 1 : 0)}/{formatNumber(searchMatches.length)}</span>
          <button type="button" aria-label={t('projectsUi.traceTab.previousTraceMatch')} title={t('projectsUi.traceTab.previousTraceMatch')} disabled={!searchMatches.length} onClick={() => moveSearch(-1)} className="rounded bg-paper border border-hairline px-1.5 py-1 text-ink disabled:cursor-not-allowed disabled:opacity-40">‹</button>
          <button type="button" aria-label={t('projectsUi.traceTab.nextTraceMatch')} title={t('projectsUi.traceTab.nextTraceMatch')} disabled={!searchMatches.length} onClick={() => moveSearch(1)} className="rounded bg-paper border border-hairline px-1.5 py-1 text-ink disabled:cursor-not-allowed disabled:opacity-40">›</button>
        </div>}
        {searchQuery.trim() && <div role="listbox" aria-label={t('projectsUi.traceTab.traceSearchMatches')} className="absolute left-0 top-8 z-30 max-h-64 w-80 max-w-[calc(100vw-5rem)] overflow-auto rounded border border-hairline bg-paper p-1 shadow-xl shadow-shadow/20">
          {searchMatches.length ? searchMatches.map((match, index) => <button key={match.id} type="button" role="option" aria-selected={index === searchIndex} onClick={() => { setSelected(null); setSearchIndex(index); focusSearchMatch(match) }} className={`block w-full rounded px-2 py-1.5 text-left text-xs ${index === searchIndex ? 'bg-info-soft text-info' : 'text-graphite hover:bg-mist-soft'}`}>
            <span className="block truncate font-medium">{formatInvocation(match, t)}</span>
            <span className="block truncate font-mono text-xs text-ash">{match.details?.task_id || match.details?.tool_call_id || match.run_id || match.id}</span>
          </button>) : <div className="px-2 py-2 text-xs text-ash">{t('projectsUi.traceTab.noMatches')}</div>}
        </div>}
      </div>
      <label className="flex min-w-0 max-w-full items-center gap-1 text-graphite">{t('projectsUi.runsPanel.run')}
        <select className="min-w-0 rounded border border-control-line bg-paper px-1.5 py-1 text-xs text-ink" value={activeSettings.runId} onChange={event => updateSettings(settings => ({ ...settings, runId: event.target.value, collapsedIds: [] }))}>
          <option value="">{t('projectsUi.traceTab.allRuns')}</option>
          {runs.map(run => <option key={run.id} value={run.run_id || run.id}>{maskBrand(run.title) || t('projectsUi.runsPanel.run')} · {run.run_id || run.id}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-1" aria-label={t('projectsUi.traceTab.traceTypeFilters')}>
        {TRACE_FILTERS.map(([filter, key]) => <button key={filter} type="button" aria-pressed={activeSettings.enabled[filter] !== false} onClick={() => updateSettings(settings => ({ ...settings, enabled: { ...settings.enabled, [filter]: settings.enabled[filter] === false }, collapsedIds: [] }))} className={`rounded px-2 py-1 ${activeSettings.enabled[filter] !== false ? 'bg-paper border border-hairline hover:bg-mist-soft text-ink' : 'bg-paper text-ash line-through'}`}>{t(key)}</button>)}
      </div>
      <div className="flex items-center gap-1">
        <button type="button" className="rounded bg-paper border border-hairline px-2 py-1 hover:bg-mist-soft" onClick={() => updateSettings(settings => ({ ...settings, collapsedIds: [] }))}>{t('projectsUi.traceTab.expandAll')}</button>
        <button type="button" className="rounded bg-paper border border-hairline px-2 py-1 hover:bg-mist-soft" onClick={() => updateSettings(settings => ({ ...settings, collapsedIds: collapsibleIds }))}>{t('projectsUi.traceTab.collapseAll')}</button>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <span className="font-mono text-graphite">{t('projectsUi.traceTab.stats', {
          runs: trace.stats?.runs ?? 0, tasks: trace.stats?.tasks ?? 0, agents: trace.stats?.agents ?? 0,
          llm: trace.stats?.llm_calls ?? 0, tools: trace.stats?.tools ?? 0, approvals: trace.stats?.approvals ?? 0,
        })}</span>
      </div>
    </div>
    <div className="flex flex-wrap gap-x-3 gap-y-1 px-3 py-1.5 text-xs text-graphite border-b border-hairline" aria-label={t('projectsUi.traceTab.traceLegend')}>
      {TRACE_LEGEND.map(([label, palette]) => <span className="inline-flex items-center gap-1" key={palette}><i className="h-2 w-2 rounded-full" style={{ backgroundColor: paletteCss[`trace-${palette}`] }} />{t(`projectsUi.traceTab.legend.${palette}`, { defaultValue: label })}</span>)}
      <span className="ml-auto text-ash">{t('projectsUi.traceTab.solidStructuredDashedTemporalLegacy')}</span>
    </div>
    {trace.completeness?.status === 'partial' && <div className="px-3 py-2 text-warning text-xs border-b border-warning-line">{t('projectsUi.traceTab.partialTrace')}{' '}{maskBrand((trace.completeness.warnings || []).join(', '))}</div>}
    {requestError && <div role="alert" className="px-3 py-2 text-danger text-xs border-b border-danger-line">
      {errorMessage(requestError, 'projectsUi.traceTab.loadFailed')}
      {requestError.message && <details><summary>{t('common.technicalDetails')}</summary>{maskBrand(requestError.message)}</details>}
    </div>}
    <div ref={flowContainer} className="flex-1 min-h-0 relative">
      <ReactFlow id={flowId} ariaLabelConfig={flowLabels} style={{ width: '100%', height: '100%' }} nodeTypes={nodeTypes} nodes={visibleNodes} edges={visibleEdges} onNodesChange={measureNodes} minZoom={0.5} maxZoom={16} fitView fitViewOptions={{ padding: 0.2, minZoom: 0.25, maxZoom: 1.5 }} onInit={instance => { flowInstance.current = instance; if (activeMatch) focusSearchMatch(activeMatch) }} onNodeClick={(_, node) => setSelected(node.data.trace)}>
        <MiniMap nodeColor={minimapNodeColor} />
        <Controls />
        <Background />
      </ReactFlow>
      {visibleNodes.length === 0 && <div className="absolute inset-0 flex items-center justify-center text-ash text-sm">{t('projectsUi.traceTab.noMeaningfulExecutionNodesAvailableForTheSelectedFilters')}</div>}
    </div>
    {selected && <aside className="absolute z-20 right-0 top-0 h-full w-full max-w-sm bg-paper border-l border-hairline p-4 overflow-auto shadow-2xl shadow-shadow/20">
      <button className="float-right text-graphite hover:text-ink" onClick={() => setSelected(null)} aria-label={t('projectsUi.traceTab.closeDetails')}>×</button>
      <h3 className="text-ink font-semibold pr-8">{maskBrand(selected.title)}</h3>
      {selected.type === 'input' && selected.details?.prompt && <section className="mt-4">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-warning">{t('projectsUi.traceTab.userPrompt')}</h4>
        <pre className="mt-2 max-h-[55vh] overflow-auto whitespace-pre-wrap break-words rounded border border-hairline bg-canvas p-3 text-sm leading-relaxed text-ink">{maskBrand(selected.details.prompt)}</pre>
      </section>}
      <TraceDetailsPanel selected={selected} payloadLoading={payloadLoading} onLoadPayload={loadSelectedPayload} />
      {selected.type === 'output' && <button className="mt-3 px-2 py-1 rounded bg-action text-action-fg hover:bg-action-hover text-xs" disabled={payloadLoading || !selected.details?.payload_available} onClick={loadSelectedPayload}>{payloadLoading ? t('projectsUi.shared.loading') : t('projectsUi.traceDetailsPanel.loadPayload')}</button>}
      {(selected.type === 'agent_attempt' && firstCallId) && <AgentInvocationInspector callId={firstCallId} rounds={rounds} onClose={() => setSelected(null)} />}
      {selected.type === 'llm_call' && selected.details?.call_id && <AgentInvocationInspector callId={selected.details.call_id} rounds={[{ callId: selected.details.call_id, turnIndex: selected.details.turn_index }]} onClose={() => setSelected(null)} />}
      {['result', 'output'].includes(selected.type) && (selected.details?.output_source || selected.details?.result_source) === 'not_recorded' && <p className="mt-3 text-xs text-ash">{t(selected.type === 'output' ? 'projectsUi.traceTab.noOutput' : 'projectsUi.traceTab.noResult')}</p>}
      {['result', 'output'].includes(selected.type) && selected.details?.artifact_path && <p className="mt-3 text-xs text-graphite">{t('projectsUi.traceTab.artifact')}{' '}<span className="font-mono">{maskBrand(selected.details.artifact_path)}</span></p>}
      {['result', 'output'].includes(selected.type) && selected.details?.deployment_url && <a className="mt-3 inline-block text-xs text-info hover:text-info/80 underline" href={selected.details.deployment_url} target="_blank" rel="noreferrer">{t('projectsUi.approvalCardV2.openDeployment')}</a>}
      {!['tool', 'tool_call', 'tool_result', 'result'].includes(selected.type) && <pre className="text-xs text-graphite whitespace-pre-wrap mt-3">{maskBrandJson(selected.details || {})}</pre>}
    </aside>}
  </div>
}
