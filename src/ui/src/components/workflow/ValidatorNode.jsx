import { useTranslation } from '../../localization/useTranslation'
import { memo } from 'react'
import { Handle, Position } from '@xyflow/react'
import { maskBrand } from '../../utils/brand'

function ValidatorNode({ data, selected }) {
  const t = useTranslation()
  const checkCount = data.checks?.length ?? 0
  return (
    <div className="relative flex items-center justify-center" style={{ width: 120, height: 120 }}>
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !bg-node-validator !border-paper"
        style={{ top: -6 }}
      />
      {/* Diamond shape via rotated square */}
      <div
        className={`absolute w-[85px] h-[85px] rotate-45 border-2 cursor-pointer
          ${selected ? 'border-node-validator-line ring-2 ring-ink bg-node-validator-fill' : 'border-node-validator-line bg-node-validator-fill'}`}
      />
      {/* Label (not rotated) */}
      <div className="relative z-10 text-center pointer-events-none">
        <div className="text-node-validator text-xs font-semibold uppercase tracking-wider max-w-[90px] truncate">
          {t('workflowUi.node.checkCount', { count: checkCount })}
        </div>
        <div className="text-ink text-xs font-medium mt-0.5 max-w-[90px] truncate">
          {maskBrand(data.label) || data.id || t('workflowUi.node.type.validator')}
        </div>
      </div>
      {/* Approved handle (left-bottom) — green */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="approved"
        className="!w-3 !h-3 !bg-success !border-paper"
        style={{ left: '35%', bottom: -6 }}
      />
      {/* Rejected handle (right-bottom) — red */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="rejected"
        className="!w-3 !h-3 !bg-danger !border-paper"
        style={{ left: '65%', bottom: -6 }}
      />
    </div>
  )
}

export default memo(ValidatorNode)
