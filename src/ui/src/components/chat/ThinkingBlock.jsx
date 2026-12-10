import { useTranslation } from '../../localization/useTranslation'
import { useState, useEffect } from 'react'
import { ChevronDown, ChevronRight, Brain, Wrench, CheckCircle, XCircle, Loader } from 'lucide-react'
import { maskBrand, maskBrandJson } from '../../utils/brand'

/**
 * ThinkingBlock - Displays a collapsible thinking/reasoning section
 * Similar to Cursor/Windsurf "Thought for X seconds" UI
 */
export function ThinkingBlock({ content, thinkingTime, isStreaming = false }) {
  const t = useTranslation()
  const [isExpanded, setIsExpanded] = useState(false)
  
  return (
    <div className="my-2">
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="flex items-center gap-2 text-sm text-ash hover:text-ink transition-colors"
      >
        {isExpanded ? (
          <ChevronDown className="w-4 h-4" />
        ) : (
          <ChevronRight className="w-4 h-4" />
        )}
        <Brain className="w-4 h-4 text-violet" />
        <span>
          {isStreaming ? (
            <>{t('projectsUi.agentInvocationInspector.thinking')}<span className="animate-pulse">...</span></>
          ) : (
            <>{t('projectsUi.thinkingBlock.thoughtFor', { seconds: Math.round(thinkingTime || 0) })}</>
          )}
        </span>
      </button>
      
      {isExpanded && content && (
        <div className="mt-2 ml-6 pl-4 border-l-2 border-violet-line text-sm text-graphite whitespace-pre-wrap">
          {maskBrand(content)}
        </div>
      )}
    </div>
  )
}

/**
 * ToolCallBlock - Displays a tool call with its result
 */
export function ToolCallBlock({ 
  name, 
  arguments: args, 
  result, 
  status = 'pending',
  isStreaming = false 
}) {
  const t = useTranslation()
  const [isExpanded, setIsExpanded] = useState(false)
  
  const statusIcon = {
    pending: <Loader className="w-4 h-4 text-info animate-spin" />,
    executing: <Loader className="w-4 h-4 text-warning animate-spin" />,
    completed: <CheckCircle className="w-4 h-4 text-success" />,
    error: <XCircle className="w-4 h-4 text-danger" />,
  }[status] || <Wrench className="w-4 h-4 text-ash" />
  
  const statusText = {
    pending: 'Calling',
    executing: 'Executing',
    completed: 'Completed',
    error: 'Failed',
  }[status] || status
  
  // Parse arguments for display
  let parsedArgs = args
  try {
    if (typeof args === 'string') {
      parsedArgs = JSON.parse(args)
    }
  } catch {
    // Keep as string
  }
  
  return (
    <div className="my-2 bg-paper rounded-lg border border-hairline">
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left"
      >
        {isExpanded ? (
          <ChevronDown className="w-4 h-4 text-ash" />
        ) : (
          <ChevronRight className="w-4 h-4 text-ash" />
        )}
        {statusIcon}
        <span className="text-graphite font-mono">{maskBrand(name)}</span>
        <span className="text-ash text-xs ml-auto">{statusText}</span>
      </button>
      
      {isExpanded && (
        <div className="px-3 pb-3 space-y-2">
          {/* Arguments */}
          {parsedArgs && (
            <div>
              <div className="text-xs text-ash mb-1">{t('projectsUi.thinkingBlock.arguments')}</div>
              <pre className="text-xs bg-mist-soft p-2 rounded overflow-x-auto text-graphite">
                {typeof parsedArgs === 'string' ? maskBrand(parsedArgs) : maskBrandJson(parsedArgs)}
              </pre>
            </div>
          )}
          
          {/* Result */}
          {result && (
            <div>
              <div className="text-xs text-ash mb-1">{t('projectsUi.thinkingBlock.result')}</div>
              <pre className={`text-xs p-2 rounded overflow-x-auto ${
                status === 'error' ? 'bg-danger-soft text-danger' : 'bg-mist-soft text-graphite'
              }`}>
                {typeof result === 'string' ? maskBrand(result) : maskBrandJson(result)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * StreamingContent - Combines thinking blocks, tool calls, and text output
 */
export function StreamingContent({ 
  thinkingBlocks = [], 
  toolCalls = [], 
  textContent = '',
  isStreaming = false,
  currentThinking = null,
}) {
  return (
    <div className="space-y-2">
      {/* Completed thinking blocks */}
      {thinkingBlocks.map((block, idx) => (
        <ThinkingBlock 
          key={`thinking-${idx}`}
          content={block.content}
          thinkingTime={block.thinking_time || block.thinkingTime}
        />
      ))}
      
      {/* Current streaming thinking */}
      {currentThinking && (
        <ThinkingBlock 
          content={currentThinking.content}
          isStreaming={true}
        />
      )}
      
      {/* Tool calls */}
      {toolCalls.map((tc, idx) => (
        <ToolCallBlock
          key={`tool-${tc.call_id || idx}`}
          name={tc.name}
          arguments={tc.arguments}
          result={tc.result}
          status={tc.status}
        />
      ))}
      
      {/* Text content */}
      {textContent && (
        <div className="text-ink whitespace-pre-wrap">
          {maskBrand(textContent)}
          {isStreaming && <span className="animate-pulse">|</span>}
        </div>
      )}
    </div>
  )
}

export default StreamingContent
