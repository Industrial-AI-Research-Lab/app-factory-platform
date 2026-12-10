import { useTranslation } from '../../localization/useTranslation'
import { memo } from 'react'
import { BaseEdge, getBezierPath, EdgeLabelRenderer } from '@xyflow/react'
import { paletteCss as palette } from '../../theme/palette'

const EDGE_STYLES = {
  approved: { stroke: palette.success, strokeDasharray: 'none', label: 'workflowUi.flow.approved', labelBg: palette['success-soft'] },
  rejected: { stroke: palette.danger, strokeDasharray: '6 3', label: 'workflowUi.flow.rejected', labelBg: palette['danger-soft'] },
  default:  { stroke: palette.ash, strokeDasharray: 'none', label: '', labelBg: palette.mist },
}

function ConditionalEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
  selected,
  interactionWidth,
}) {
  const t = useTranslation()
  const condition = data?.condition || 'default'
  const style = EDGE_STYLES[condition] || EDGE_STYLES.default

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  })

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        interactionWidth={interactionWidth}
        style={{
          stroke: selected ? palette.ink : style.stroke,
          strokeWidth: selected ? 2.5 : 2,
          strokeDasharray: style.strokeDasharray,
          transition: 'stroke 0.2s',
        }}
      />
      {style.label && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
            }}
            className="nodrag nopan"
          >
            <span
              className="text-xs font-medium px-1.5 py-0.5 rounded"
              style={{ backgroundColor: style.labelBg, color: style.stroke }}
            >
              {t(style.label)}
            </span>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

export default memo(ConditionalEdge)
