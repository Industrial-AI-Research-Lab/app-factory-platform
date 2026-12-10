import { useTranslation } from '../../localization/useTranslation'
import { memo } from 'react'
import { Handle, Position } from '@xyflow/react'
import { maskBrand } from '../../utils/brand'

function ExecutionNode({ data, selected }) {
  const t = useTranslation()
  return (
    <div
      className={`min-w-[180px] bg-paper border-2 rounded-lg shadow-lg cursor-pointer
        ${selected ? 'border-node-execution-line ring-2 ring-ink' : 'border-node-execution-line'}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !bg-node-execution !border-paper"
      />
      <div className="px-3 py-1.5 bg-node-execution-fill border-b border-node-execution-line rounded-t-lg">
        <span className="text-node-execution text-xs font-semibold uppercase tracking-wider">{t('workflowUi.node.type.execution')}</span>
      </div>
      <div className="px-3 py-2">
        <div className="text-ink text-sm font-medium truncate">
          {maskBrand(data.label) || data.id || t('workflowUi.node.type.execution')}
        </div>
        {data.description && (
          <div className="text-ash text-xs mt-0.5 truncate">
            {maskBrand(data.description)}
          </div>
        )}
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-3 !h-3 !bg-node-execution !border-paper"
      />
    </div>
  )
}

export default memo(ExecutionNode)
