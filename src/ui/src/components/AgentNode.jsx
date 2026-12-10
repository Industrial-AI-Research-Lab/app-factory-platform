import { memo } from 'react'
import { Handle, Position } from '@xyflow/react'
import { Bot } from 'lucide-react'

const AgentNode = memo(({ data, isConnectable }) => {
  return (
    <div className="px-4 py-3 shadow-lg rounded-lg border-2 border-info-line bg-paper">
      <Handle
        type="target"
        position={Position.Top}
        isConnectable={isConnectable}
        className="w-3 h-3"
      />
      
      <div className="flex items-center gap-2">
        <Bot className="w-4 h-4 text-info" />
        <div>
          <div className="text-sm font-medium text-ink">{data.label}</div>
          <div className="text-xs text-ash">{data.agentType}</div>
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        isConnectable={isConnectable}
        className="w-3 h-3"
      />
    </div>
  )
})

AgentNode.displayName = 'AgentNode'

export default AgentNode
