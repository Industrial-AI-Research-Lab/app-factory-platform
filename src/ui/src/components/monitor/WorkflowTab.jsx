import { useFlowLabels } from '../../localization/useFlowLabels'
import { useTranslation } from '../../localization/useTranslation'
import { useErrorMessage } from '../../localization/useErrorMessage'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { memo, useEffect, useId, useMemo, useState } from 'react'
import { ReactFlow, Background, Controls, MarkerType, ReactFlowProvider } from '@xyflow/react'
import '../../theme/reactFlow.css'
import { paletteCss } from '../../theme/palette'
import { ExternalLink, GitBranch } from 'lucide-react'
import { apiJson } from '../../utils_api'
import { parseTimestamp } from '../../utils_time'
import { maskBrand } from '../../utils/brand'
import { apiToReactFlow } from '../../utils/workflow_serializer'
import {
  canOpenWorkflowInEditor,
  deriveWorkflowNodeRunStatus,
} from '../../utils/workflowNodeRunStatus'
import { reactFlowNodeTypes } from '../workflow/nodeTypes'
import ConditionalEdge from '../workflow/ConditionalEdge'

function withRunStatus(Node) {
  return memo(function RunStatusNode(props) {
    const runStatus = props.data?.runStatus
    const ring =
      runStatus === 'current'
        ? 'rounded-lg ring-2 ring-warning ring-offset-2 ring-offset-paper'
        : runStatus === 'passed'
          ? 'rounded-lg ring-1 ring-success'
          : ''
    return (
      <div className={ring || undefined}>
        <Node {...props} selected={false} />
      </div>
    )
  })
}

const nodeTypes = reactFlowNodeTypes(withRunStatus)

const edgeTypes = { conditionalEdge: ConditionalEdge }
const defaultEdgeOptions = { markerEnd: { type: MarkerType.ArrowClosed } }
const EMPTY_ITEMS = []

function WorkflowCanvas({ nodes, edges }) {
  const flowId = useId()
  const flowLabels = useFlowLabels()
  return (
    <div className="h-[560px] rounded-lg border border-hairline bg-canvas">
      <ReactFlow id={flowId} ariaLabelConfig={flowLabels}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultEdgeOptions={defaultEdgeOptions}
        defaultMarkerColor={paletteCss.ash}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        panOnDrag
        zoomOnScroll
        fitView
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={16} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  )
}

export default function WorkflowTab({ project, events = EMPTY_ITEMS, viewer, runRestored = false }) {
  const t = useTranslation()
  const errorMessage = useErrorMessage()
  const { formatDate } = useLocaleFormat()
  const projectId = project?.project_id
  const activeRunId = project?.current_run_id || project?.run_id
  const [payload, setPayload] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!projectId) return
    let cancelled = false
    setPayload(null)
    setError(null)
    apiJson(`/projects/${projectId}/workflow`)
      .then((data) => {
        if (!cancelled) setPayload(data)
      })
      .catch((err) => {
        if (!cancelled) {
          setPayload(null)
          setError(err)
        }
      })
    return () => {
      cancelled = true
    }
  }, [projectId, activeRunId])

  const wireNodes = payload?.workflow?.nodes || EMPTY_ITEMS
  const wireEdges = payload?.workflow?.edges || EMPTY_ITEMS
  const { statusById, phaseHistoryUnavailable, currentPhaseRaw } = useMemo(
    () =>
      deriveWorkflowNodeRunStatus({
        nodes: wireNodes,
        edges: wireEdges,
        currentPhase: project?.current_phase,
        projectStatus: project?.status,
        events,
        runRestored,
      }),
    [wireNodes, wireEdges, project?.current_phase, project?.status, events, runRestored]
  )

  const graph = useMemo(() => {
    if (payload?.state !== 'found' || !payload.workflow) return null
    const { nodes, edges } = apiToReactFlow(payload.workflow)
    return {
      nodes: nodes.map((n) => ({
        ...n,
        data: { ...n.data, runStatus: statusById[n.id] || null },
        draggable: false,
        selectable: false,
        connectable: false,
      })),
      edges,
    }
  }, [payload, statusById])

  const changedBanner = useMemo(() => {
    if (payload?.state !== 'found' || !payload.workflow) return null
    const updated = parseTimestamp(payload.workflow.updated_at)
    const created = parseTimestamp(project?.created_at)
    if (!updated || !created || updated.getTime() <= created.getTime()) return null
    return t('projects.confirm.restart.changed', { time: formatDate(updated) })
  }, [payload, project?.created_at, formatDate, t])

  const editorWorkflowId = payload?.workflow?.id
  const showEditor =
    payload?.state === 'found' &&
    Boolean(editorWorkflowId) &&
    canOpenWorkflowInEditor(viewer, payload.workflow?.tenant_id)

  const title =
    payload?.workflow?.display_name ||
    payload?.workflow?.name ||
    payload?.workflow_id ||
    t('projects.workflow')

  if (error) {
    return (
      <div className="bg-paper border border-hairline rounded-lg p-6 text-sm text-danger">{errorMessage(error, 'projectsUi.workflowTab.loadFailed')}</div>
    )
  }

  if (!payload) {
    return (
      <div className="bg-paper border border-hairline rounded-lg p-8 text-center text-ash text-sm">
        {t('projectsUi.workflowTab.loadingWorkflow')}
      </div>
    )
  }

  if (payload.state === 'not_recorded') {
    return (
      <div className="bg-paper border border-hairline rounded-lg p-8 text-center text-graphite text-sm">
        {t('projectsUi.workflowTab.thisProjectHasNoRecordedWorkflow')}
      </div>
    )
  }

  if (payload.state === 'deleted') {
    return (
      <div className="bg-paper border border-hairline rounded-lg p-8 text-center text-graphite text-sm">
        {t('projectsUi.workflowTab.deleted', { id: maskBrand(payload.workflow_id) })}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <GitBranch className="w-4 h-4 text-ash flex-shrink-0" />
          <div className="text-ink font-medium truncate">{maskBrand(title)}</div>
        </div>
        {showEditor && (
          <a
            href={`/workflow-builder?workflow=${encodeURIComponent(editorWorkflowId)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded bg-paper border border-hairline hover:bg-mist-soft text-ink"
          >
            <ExternalLink className="w-3 h-3" />
            <span>{t('projectsUi.workflowTab.openInEditor')}</span>
          </a>
        )}
      </div>

      {changedBanner && (
        <div className="text-xs text-warning bg-warning-soft border border-warning-line rounded px-3 py-2">
          {changedBanner}
        </div>
      )}
      {phaseHistoryUnavailable && (
        <div className="text-xs text-ash">{t('projectsUi.workflowTab.phaseHistoryNotAvailable')}</div>
      )}
      {currentPhaseRaw && (
        <div className="text-xs text-graphite">
          {t('projectsUi.workflowTab.currentPhase')}{' '}{maskBrand(currentPhaseRaw)}
        </div>
      )}

      <ReactFlowProvider>
        <WorkflowCanvas nodes={graph.nodes} edges={graph.edges} />
      </ReactFlowProvider>
    </div>
  )
}
