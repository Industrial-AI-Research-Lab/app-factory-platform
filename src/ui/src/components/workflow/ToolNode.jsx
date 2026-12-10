import { memo } from 'react'
import { Handle, Position } from '@xyflow/react'
import { maskBrand } from '../../utils/brand'

function ToolNode({ data, selected }) {
  const writes = Array.isArray(data.writes) ? data.writes : []
  return (
    <div
      className={`min-w-[180px] bg-paper border-2 border-node-tool-line rounded-lg shadow-lg cursor-pointer
        ${selected ? 'ring-2 ring-ink' : ''}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !bg-node-tool !border-paper"
      />
      <div className="px-3 py-1.5 bg-node-tool-fill border-b border-node-tool-line rounded-t-lg">
        <span className="text-node-tool text-xs font-semibold uppercase tracking-wider">Tool</span>
      </div>
      <div className="px-3 py-2">
        <div className="text-ink text-sm font-medium truncate">
          {maskBrand(data.label) || data.id || 'Tool'}
        </div>
        {data.operation && (
          <div className="text-ash text-xs mt-0.5 truncate">
            {data.operation}
            {data.server ? ` @ ${data.server}` : ''}
          </div>
        )}
        {writes.length > 0 && (
          <div className="text-ash text-xs truncate">
            writes: {writes.join(', ')}
          </div>
        )}
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-3 !h-3 !bg-node-tool !border-paper"
      />
    </div>
  )
}

export default memo(ToolNode)
