/**
 * useMessages Hook
 * 
 * Fetches and subscribes to messages for a project using the unified message system.
 * Replaces the complex message reconstruction logic in useChatMessages.
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import { apiFetch, apiUrl } from '../utils_api'
import { createFetchEventSource } from '../utils/fetchEventSource'
import { messagesFetchStillCurrent } from '../utils/messagesFetchScope'
import { mergeMessageUpdates, approvalWatchIds } from '../utils/messageUpdates'

/**
 * Hook for fetching and subscribing to project messages.
 * 
 * @param {string} projectId - Project ID
 * @param {Object} options - Options
 * @param {string} options.runId - Optional run ID filter
 * @param {boolean} options.enableSSE - Enable SSE subscription (default: true)
 * @param {number} options.resetNonce - Bump to reset message state after revert
 * @returns {Object} { messages, isLoading, error, refetch, pendingApproval }
 */
export function useMessages(projectId, options = {}) {
  const { runId, enableSSE = true, resetNonce = 0 } = options
  
  const [loadedScope, setLoadedScope] = useState(null)
  const [messages, setMessages] = useState([])
  const [files, setFiles] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [pendingApproval, setPendingApproval] = useState(null)
  
  const lastSequenceRef = useRef(0)
  const eventSourceRef = useRef(null)
  const mountedRef = useRef(true)
  const abortRef = useRef(null)
  const messagesRef = useRef([])
  messagesRef.current = messages
  // Latest props for stale-fetch guards — mountedRef alone fails when runId
  // changes: cleanup sets false then the new effect sets true again.
  const scopeRef = useRef({ projectId, runId })
  scopeRef.current = { projectId, runId }

  // Fetch messages
  const fetchMessages = useCallback(async (afterSequence = 0) => {
    if (!projectId) return

    const requested = { projectId, runId }
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    
    try {
      const params = new URLSearchParams()
      if (afterSequence > 0) params.set('after', afterSequence.toString())
      if (runId) params.set('run_id', runId)
      approvalWatchIds(messagesRef.current).forEach(id => params.append('approval_ids', id))
      // Journal records ship as bounded previews; the feed renders them as
      // tool action cards (hanging call = "awaiting result")
      params.set('include_journal', '1')

      const url = `/projects/${projectId}/messages?${params.toString()}`
      const res = await apiFetch(url, { signal: controller.signal })
      
      if (!res.ok) {
        throw new Error(`Failed to fetch messages: ${res.status}`)
      }
      
      const data = await res.json()

      if (controller.signal.aborted) return
      if (!mountedRef.current) return
      if (!messagesFetchStillCurrent(requested, scopeRef.current)) return
      
      if (afterSequence === 0) {
        // Initial fetch - replace all messages
        setMessages(data.messages || [])
      } else {
        setMessages(prev => mergeMessageUpdates(prev, data.messages || []))
      }

      // The whole list, not a delta. No array means the server's file read
      // failed — keep the last list; [] is a real empty set.
      if (Array.isArray(data.files)) {
        setFiles(data.files)
      }
      
      lastSequenceRef.current = afterSequence === 0 ? (data.latest_sequence || 0) : Math.max(lastSequenceRef.current, data.latest_sequence || 0)
      
      // Find pending approval
      const pending = (data.messages || []).find(
        m => m.type === 'approval' && m.status === 'pending'
      )
      setPendingApproval(prev => {
        if (afterSequence === 0 || pending) return pending || null
        return (data.messages || []).some(message => message.id === prev?.id) ? null : prev
      })
      
      setError(null)
    } catch (err) {
      if (err?.name === 'AbortError') return
      if (mountedRef.current && messagesFetchStillCurrent(requested, scopeRef.current)) {
        setError(err)
        console.error('Error fetching messages:', err)
      }
    }
  }, [projectId, runId])

  // Initial fetch
  useEffect(() => {
    if (!projectId) {
      setLoadedScope(null)
      setMessages([])
      setFiles([])
      setIsLoading(false)
      return
    }
    
    mountedRef.current = true
    setIsLoading(true)
    setFiles([])
    lastSequenceRef.current = 0

    let active = true
    const requested = { projectId, runId }
    fetchMessages(0).finally(() => {
      if (!active || !messagesFetchStillCurrent(requested, scopeRef.current)) return
      setLoadedScope({ projectId, runId, resetNonce })
      setIsLoading(false)
    })
    
    return () => {
      active = false
      mountedRef.current = false
      abortRef.current?.abort()
    }
  }, [projectId, runId, resetNonce, fetchMessages])

  // SSE subscription for real-time updates
  useEffect(() => {
    if (!projectId || !enableSSE || !loadedScope ||
        loadedScope.projectId !== projectId || loadedScope.runId !== runId ||
        loadedScope.resetNonce !== resetNonce) return

    let opened = false
    
    const sseUrl = () => {
      const params = new URLSearchParams({ after: lastSequenceRef.current.toString(), include_journal: '1' })
      if (runId) params.set('run_id', runId)
      approvalWatchIds(messagesRef.current).forEach(id => params.append('approval_ids', id))
      return apiUrl(`/projects/${projectId}/messages/stream?${params.toString()}`)
    }

    const handleMessage = (data) => {
      try {
        const message = JSON.parse(data)
        
        setMessages(prev => {
          const existingIdx = prev.findIndex(m => m.id === message.id)
          if (existingIdx >= 0) {
            const updated = [...prev]
            updated[existingIdx] = message
            return updated
          }
          
          const updated = [...prev, message].sort((a, b) => a.sequence - b.sequence)
          return updated
        })
        
        lastSequenceRef.current = Math.max(lastSequenceRef.current, message.sequence || 0)
        
        if (message.type === 'approval') {
          if (message.status === 'pending') {
            setPendingApproval(message)
          } else {
            setPendingApproval(prev => prev?.id === message.id ? null : prev)
          }
        }
      } catch (err) {
        console.error('Error parsing SSE message:', err)
      }
    }

    const handleFiles = (data) => {
      try {
        const parsed = JSON.parse(data)
        if (Array.isArray(parsed?.files)) {
          setFiles(parsed.files)
        }
      } catch (err) {
        console.error('Error parsing SSE files:', err)
      }
    }

    const sse = createFetchEventSource(sseUrl, {
      onOpen: () => {
        if (opened) fetchMessages(lastSequenceRef.current)
        opened = true
      },
      onEvent: (type, data) => {
        if (type === 'message') {
          handleMessage(data)
        } else if (type === 'files') {
          handleFiles(data)
        } else if (type === 'error') {
          // Backend poll/feed errors — do not clear files; next good tick refreshes.
          console.warn('SSE messages error event', data)
        } else if (type === 'connected') {
          try {
            const parsed = JSON.parse(data)
            lastSequenceRef.current = Math.max(lastSequenceRef.current, parsed.last_sequence || 0)
          } catch (err) { console.warn('Invalid message stream cursor:', err) }
        }
      },
      onError: (err) => {
        console.warn('SSE connection error, will retry...', err)
      },
    })
    eventSourceRef.current = sse
    
    return () => {
      sse.close()
      eventSourceRef.current = null
    }
  }, [projectId, runId, enableSSE, resetNonce, fetchMessages, loadedScope])

  // Refetch function for manual refresh
  const refetch = useCallback(() => {
    const requested = { projectId, runId }
    setIsLoading(true)
    return fetchMessages(0).finally(() => {
      if (!mountedRef.current) return
      if (!messagesFetchStillCurrent(requested, scopeRef.current)) return
      setIsLoading(false)
    })
  }, [fetchMessages, projectId, runId])

  // Update message status (for local optimistic updates)
  const updateMessageStatus = useCallback((messageId, newStatus) => {
    setMessages(prev => prev.map(m => 
      m.id === messageId ? { ...m, status: newStatus } : m
    ))
    
    // Update pending approval if needed
    if (newStatus !== 'pending') {
      setPendingApproval(prev => prev?.id === messageId ? null : prev)
    }
  }, [])

  return {
    messages,
    files,
    isLoading,
    error,
    refetch,
    pendingApproval,
    updateMessageStatus,
    lastSequence: lastSequenceRef.current
  }
}

/**
 * Hook for sending messages to a project.
 * 
 * @param {string} projectId - Project ID
 * @param {Object} options - Options
 * @returns {Object} { sendMessage, isSending }
 */
export function useSendMessage(projectId, options = {}) {
  const { runId } = options
  const [isSending, setIsSending] = useState(false)

  const sendMessage = useCallback(async (content, metadata = {}) => {
    if (!projectId || !content?.trim()) return null
    
    setIsSending(true)
    
    try {
      const params = runId ? `?run_id=${runId}` : ''
      const res = await apiFetch(`/projects/${projectId}/messages${params}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: content.trim(), metadata })
      })
      
      if (!res.ok) {
        throw new Error(`Failed to send message: ${res.status}`)
      }
      
      return await res.json()
    } catch (err) {
      console.error('Error sending message:', err)
      throw err
    } finally {
      setIsSending(false)
    }
  }, [projectId, runId])

  return { sendMessage, isSending }
}

export default useMessages
