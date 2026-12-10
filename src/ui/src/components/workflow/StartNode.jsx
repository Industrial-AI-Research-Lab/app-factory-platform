import { useTranslation } from '../../localization/useTranslation'
import { memo } from 'react'
import { Handle, Position } from '@xyflow/react'

function StartNode({ data, selected }) {
  const t = useTranslation()
  return (
    <div
      className={`w-16 h-16 rounded-full bg-node-start-fill border-2 flex items-center justify-center cursor-pointer
        ${selected ? 'border-node-start-line ring-2 ring-ink' : 'border-node-start-line'}`}
    >
      <span className="text-node-start text-xs font-bold tracking-wide">{t('workflowUi.node.type.start')}</span>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-3 !h-3 !bg-node-start !border-paper"
      />
    </div>
  )
}

export default memo(StartNode)
