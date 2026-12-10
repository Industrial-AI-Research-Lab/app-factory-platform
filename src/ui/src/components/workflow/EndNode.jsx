import { useTranslation } from '../../localization/useTranslation'
import { memo } from 'react'
import { Handle, Position } from '@xyflow/react'

function EndNode({ data, selected }) {
  const t = useTranslation()
  return (
    <div
      className={`w-16 h-16 rounded-full bg-node-end-fill border-2 flex items-center justify-center cursor-pointer
        ${selected ? 'border-node-end-line ring-2 ring-ink' : 'border-node-end-line'}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !bg-node-end !border-paper"
      />
      <span className="text-node-end text-xs font-bold tracking-wide">{t('workflowUi.node.type.end')}</span>
    </div>
  )
}

export default memo(EndNode)
