import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { useTranslation } from '../../localization/useTranslation'
/**
 * ToolCallMessage Component
 *
 * Renders one tool journal action: a tool_call paired with its tool_result
 * (matched upstream by buildToolJournalIndex), a hanging call ("awaiting
 * result" — the point where the agent stopped), or an orphan result whose
 * call fell outside the fetched window.
 */

import { Wrench, CheckCircle, XCircle, Clock, Download } from 'lucide-react'
import { maskBrand } from '../../utils/brand'
import { withJsonTextExpanded } from '../../utils/toolResultDisplay'
import { spilledResultRefId } from '../../utils/spilledToolResult'
import { archiveRefPath } from '../monitor/generatedArtifactFiles'
import { openPresignedDownload } from '../../utils_api'
import { notify } from '../../utils_notify'

const STATE_CONFIG = {
  ok: {
    icon: CheckCircle,
    label: 'ok',
    iconClass: 'text-success',
    badgeClass: 'text-success bg-success-soft',
  },
  error: {
    icon: XCircle,
    label: 'error',
    iconClass: 'text-danger',
    badgeClass: 'text-danger bg-danger-soft',
  },
  awaiting: {
    icon: Clock,
    label: 'awaiting result',
    iconClass: 'text-warning animate-pulse',
    badgeClass: 'text-warning bg-warning-soft',
  },
}

/** Journal tool_result.status is only ok|error (ADR 0021); one UI error state. */
export function toolJournalUiState(result) {
  if (!result) return 'awaiting'
  // Explicit ok only — missing/unknown journal status is not success.
  return result.status === 'ok' ? 'ok' : 'error'
}

function prettyPayload(value, expand = (parsed) => parsed) {
  if (value == null) return null
  if (typeof value !== 'string') return JSON.stringify(expand(value), null, 2)
  try {
    return JSON.stringify(expand(JSON.parse(value)), null, 2)
  } catch {
    return value
  }
}

export default function ToolCallMessage({ call, result, projectId }) {
  const { formatDate } = useLocaleFormat()
  const t = useTranslation()
  const anchor = call || result
  if (!anchor) return null

  const name = maskBrand(call?.data?.name || result?.data?.name || 'unknown tool')
  const mcpServer = maskBrand(call?.data?.mcp_server || '')
  const state = toolJournalUiState(result)
  const config = STATE_CONFIG[state]
  const StateIcon = config.icon

  const timestamp = anchor.created_at
    ? formatDate(anchor.created_at, { timeStyle: 'medium' })
    : null

  const args = prettyPayload(call?.data?.arguments)
  const resultPreview = prettyPayload(result?.data?.result, withJsonTextExpanded)
  const hasDetails = Boolean(args || resultPreview)
  const spillRef = spilledResultRefId(result)

  const downloadFullResult = async () => {
    if (!spillRef || !projectId) return
    try {
      await openPresignedDownload(archiveRefPath(projectId, spillRef, 'download-url'))
    } catch (err) {
      notify({
        title: 'Download failed',
        message: String(err?.message || err).slice(0, 300),
        variant: 'error',
        ttl: 6000,
      })
    }
  }

  return (
    <div className="flex items-start gap-3 p-3 rounded-lg border bg-paper border-hairline">
      <Wrench className="w-4 h-4 mt-0.5 flex-shrink-0 text-ash" />
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-graphite font-mono break-all">{name}</span>
          {mcpServer && (
            <span className="text-xs text-ash">
              {t('projectsUi.toolCallMessage.server')}{' '}
              <span className="font-mono break-all">{mcpServer}</span>
            </span>
          )}
          <span className={`inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded ${config.badgeClass}`}>
            <StateIcon className={`w-3 h-3 ${config.iconClass}`} />
            {config.label}
          </span>
          {!call && (
            <span className="text-xs text-ash">{t('projectsUi.toolCallMessage.resultForAnEarlierCall')}</span>
          )}
          {timestamp && <span className="text-xs text-ash">{timestamp}</span>}
          {spillRef && projectId && (
            <button
              type="button"
              onClick={downloadFullResult}
              className="inline-flex items-center gap-1 rounded bg-paper border border-hairline px-2 py-0.5 text-xs text-ink hover:bg-mist-soft"
            >
              <Download className="w-3 h-3" />
              {t('projectsUi.toolCallMessage.downloadFullResult')}
            </button>
          )}
        </div>
        {hasDetails && (
          <details className="mt-2">
            <summary className="cursor-pointer text-xs text-ash hover:text-ink">
              {t('projects.tabs.details')}
            </summary>
            {args && (
              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-mist-soft p-2 text-xs text-graphite">
                {maskBrand(args)}
              </pre>
            )}
            {resultPreview && (
              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-mist-soft p-2 text-xs text-ash">
                {maskBrand(resultPreview)}
              </pre>
            )}
          </details>
        )}
      </div>
    </div>
  )
}
