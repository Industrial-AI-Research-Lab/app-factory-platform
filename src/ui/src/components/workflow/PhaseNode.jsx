import { useTranslation } from '../../localization/useTranslation'
import { memo } from 'react'
import { Handle, Position } from '@xyflow/react'
import { maskBrand } from '../../utils/brand'

function PhaseNode({ data, selected }) {
  const t = useTranslation()
  return (
    <div
      className={`min-w-[180px] bg-paper border-2 rounded-lg shadow-lg cursor-pointer
        ${selected ? 'border-node-phase-line ring-2 ring-ink' : 'border-node-phase-line'}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !bg-node-phase !border-paper"
      />
      <div className="px-3 py-1.5 bg-node-phase-fill border-b border-node-phase-line rounded-t-lg">
        <span className="text-node-phase text-xs font-semibold uppercase tracking-wider">{t('workflowUi.node.type.phase')}</span>
      </div>
      <div className="px-3 py-2">
        <div className="text-ink text-sm font-medium truncate">
          {maskBrand(data.phase_label || data.label) || data.id || t('workflowUi.node.type.phase')}
        </div>
        {data.task_type && (
          <div className="text-ash text-xs mt-0.5 truncate">
            {t('workflowUi.node.taskSummary', { task: maskBrand(data.task_type) })}
          </div>
        )}
        {data.agent_type && (
          <div className="text-ash text-xs truncate">
            {t('workflowUi.node.agentSummary', { agent: data.agent_type })}
          </div>
        )}
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-3 !h-3 !bg-node-phase !border-paper"
      />
    </div>
  )
}

export default memo(PhaseNode)
