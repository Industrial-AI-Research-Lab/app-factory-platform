import { memo } from 'react'
import { Handle, Position } from '@xyflow/react'
import { maskBrand } from '../../utils/brand'
import { mapSetting } from '../../utils/workflow_validation'

function MapNode({ data, selected }) {
  const writes = Array.isArray(data.writes) ? data.writes : []
  const settings = [
    `batch ${mapSetting(data, 'batch_size')}`,
    `×${mapSetting(data, 'concurrency')}`,
    `${mapSetting(data, 'max_item_attempts')} attempts`,
  ].join(' · ')
  return (
    <div
      className={`min-w-[200px] bg-paper border-2 border-node-map-line rounded-lg shadow-lg cursor-pointer
        ${selected ? 'ring-2 ring-ink' : ''}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !bg-node-map !border-paper"
      />
      <div className="px-3 py-1.5 bg-node-map-fill border-b border-node-map-line rounded-t-lg">
        <span className="text-node-map text-xs font-semibold uppercase tracking-wider">Map</span>
      </div>
      <div className="px-3 py-2">
        <div className="text-ink text-sm font-medium truncate">
          {maskBrand(data.label) || data.id || 'Map'}
        </div>
        {data.agent_type && (
          <div className="text-ash text-xs mt-0.5 truncate">{data.agent_type}</div>
        )}
        {data.items_from && (
          <div className="text-ash text-xs truncate">each of {data.items_from}</div>
        )}
        <div className="text-ash text-xs truncate">{settings}</div>
        {writes.length > 0 && (
          <div className="text-ash text-xs truncate">writes: {writes.join(', ')}</div>
        )}
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-3 !h-3 !bg-node-map !border-paper"
      />
    </div>
  )
}

export default memo(MapNode)
