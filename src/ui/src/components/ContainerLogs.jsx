import { useTranslation } from '../localization/useTranslation'
import { useErrorMessage } from '../localization/useErrorMessage'
import { useState, useEffect, useRef } from 'react'
import { apiFetch, apiUrl, createApiError } from '../utils_api'
import { Terminal, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react'
import { maskBrand } from '../utils/brand'

export default function ContainerLogs({ projectId, environmentId }) {
  const t = useTranslation()
  const errorMessage = useErrorMessage()
  const [logs, setLogs] = useState('')
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [isPageVisible, setIsPageVisible] = useState(typeof document !== 'undefined' ? !document.hidden : true)
  const logsEndRef = useRef(null)
  const refreshIntervalRef = useRef(null)

  const fetchLogs = async () => {
    if (!projectId) {
      console.log('❌ ContainerLogs: No projectId')
      return
    }
    
    console.log(`📋 ContainerLogs: Fetching logs for projectId=${projectId}, environmentId=${environmentId}`)
    
    setLoading(true)
    setError(null)

    try {
      // Include environment_id as query parameter if available
      const path = environmentId 
        ? `/projects/${projectId}/logs?environment_id=${environmentId}`
        : `/projects/${projectId}/logs`
      
      console.log(`🌐 ContainerLogs: Fetching ${apiUrl(path)}`)
      
      const response = await apiFetch(path)
      const data = await response.json()

      console.log(`📦 ContainerLogs: Response status=${response.status}, data=`, data)

      if (response.ok) {
        setLogs(data.logs || '')
        if (data.error) {
          setError({ message: data.error, code: data.code, params: data.params })
        }
        console.log(`✅ ContainerLogs: Logs updated, length=${data.logs?.length || 0}`)
      } else {
        const errorMsg = data.error || 'Failed to fetch logs'
        setError(createApiError(response.status, { ...data, detail: data.detail ?? data.error }, errorMsg))
        console.error(`❌ ContainerLogs: Error - ${errorMsg}`)
      }
    } catch (err) {
      const errorMsg = err.message || 'Network error'
      setError(err)
      console.error(`❌ ContainerLogs: Exception - ${errorMsg}`, err)
    } finally {
      setLoading(false)
    }
  }

  // Track page/tab visibility to avoid background polling
  useEffect(() => {
    const onVis = () => {
      const vis = !document.hidden
      setIsPageVisible(vis)
      if (vis && autoRefresh && !isCollapsed) {
        // Trigger an immediate refresh when regaining visibility
        fetchLogs()
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [autoRefresh, isCollapsed])

  useEffect(() => {
    // Clear any existing interval before setting a new one
    if (refreshIntervalRef.current) {
      clearInterval(refreshIntervalRef.current)
      refreshIntervalRef.current = null
    }

    // Initial fetch if we are allowed to poll now
    if (autoRefresh && isPageVisible && !isCollapsed && environmentId) {
      fetchLogs()
      refreshIntervalRef.current = setInterval(fetchLogs, 3000) // Refresh every 3 seconds
    }

    return () => {
      if (refreshIntervalRef.current) {
        clearInterval(refreshIntervalRef.current)
        refreshIntervalRef.current = null
      }
    }
  }, [projectId, environmentId, autoRefresh, isPageVisible, isCollapsed])

  // Auto-scroll to bottom when logs update
  useEffect(() => {
    if (!isCollapsed && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [logs, isCollapsed])

  const toggleAutoRefresh = () => {
    setAutoRefresh(!autoRefresh)
    if (!autoRefresh) {
      // If turning on, fetch immediately
      fetchLogs()
    }
  }

  if (!environmentId) {
    return null
  }

  return (
    <div className="bg-paper border border-hairline rounded-lg overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-hairline">
        <div className="flex items-center gap-2">
          <Terminal className="w-5 h-5 text-info" />
          <h3 className="text-lg font-semibold text-ink">{t('projectsUi.containerLogs.containerLogs')}</h3>
          <span className="text-xs text-ash font-mono bg-mist px-2 py-1 rounded">
            {environmentId}
          </span>
        </div>
        
        <div className="flex items-center gap-2">
          <button
            onClick={toggleAutoRefresh}
            className={`flex items-center gap-1 px-3 py-1 rounded text-sm ${
              autoRefresh 
                ? 'bg-ink hover:bg-ink-hover text-ink-fg'
                : 'bg-paper border border-control-line hover:bg-mist-soft text-graphite'
            }`}
          >
            <RefreshCw className={`w-4 h-4 ${autoRefresh ? 'animate-spin' : ''}`} />
            {t('projectsUi.containerLogs.autoRefresh')}{' '}{autoRefresh ? t('projectsUi.containerLogs.on') : t('projectsUi.containerLogs.off')}
          </button>
          
          <button
            onClick={fetchLogs}
            disabled={loading}
            className="flex items-center gap-1 bg-paper border border-hairline hover:bg-mist-soft text-graphite px-3 py-1 rounded text-sm"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {t('projectsUi.projects.refresh')}
          </button>

          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            aria-label={t(isCollapsed ? 'projectMisc.logs.expand' : 'projectMisc.logs.collapse')}
            aria-expanded={!isCollapsed}
            className="flex items-center gap-1 bg-paper border border-hairline hover:bg-mist-soft text-graphite px-3 py-1 rounded text-sm"
          >
            {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Logs Content */}
      {!isCollapsed && (
        <div className="p-4">
          {error && (
            <div role="alert" className="bg-danger-soft border border-danger-line rounded p-3 mb-3 text-danger">
              <p className="text-sm">{errorMessage(error, 'projectMisc.logs.failed')}</p>
              {error.message && <details><summary>{t('common.technicalDetails')}</summary>{maskBrand(error.message)}</details>}
            </div>
          )}

          <div className="bg-mist-soft rounded-lg p-4 max-h-96 overflow-y-auto font-mono text-xs">
            {logs ? (
              <pre className="text-graphite whitespace-pre-wrap">{maskBrand(logs)}</pre>
            ) : (
              <p className="text-ash text-center py-4">
                {loading ? t('projectsUi.containerLogs.loadingLogs') : t('projectsUi.containerLogs.noLogsAvailable')}
              </p>
            )}
            <div ref={logsEndRef} />
          </div>
        </div>
      )}
    </div>
  )
}
