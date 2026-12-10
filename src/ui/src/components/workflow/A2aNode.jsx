import { useTranslation } from '../../localization/useTranslation'
import { memo } from 'react'
import { Handle, Position } from '@xyflow/react'
import { maskBrand } from '../../utils/brand'

function A2aNode({ data, selected }) {
  const t = useTranslation()
  const hasServer = !!data.server_id
  return (
    <div
      className={`min-w-[180px] bg-paper border-2 rounded-lg shadow-lg cursor-pointer
        ${selected ? 'border-node-a2a-line ring-2 ring-ink' : 'border-node-a2a-line'}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !bg-node-a2a !border-paper"
      />
      <div className="px-3 py-1.5 bg-node-a2a-fill border-b border-node-a2a-line rounded-t-lg">
        <span className="text-node-a2a text-xs font-semibold uppercase tracking-wider">{t('workflowUi.node.type.a2a_agent')}</span>
      </div>
      <div className="px-3 py-2">
        <div className="text-ink text-sm font-medium truncate">
          {maskBrand(data.label) || data.id || t('workflowUi.node.type.a2a_agent')}
        </div>
        {hasServer ? (
          <div className="text-ash text-xs mt-0.5 truncate">
            {t('workflowUi.node.server', { id: String(data.server_id).slice(0, 8) })}
          </div>
        ) : (
          <div className="text-warning text-xs mt-0.5 truncate">{t('workflowUi.node.noServer')}</div>
        )}
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-3 !h-3 !bg-node-a2a !border-paper"
      />
    </div>
  )
}

export default memo(A2aNode)
