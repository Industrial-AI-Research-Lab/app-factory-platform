import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { useTranslation } from '../../localization/useTranslation'
/**
 * SystemMessage Component
 * 
 * Renders system notifications (phase changes, approval results, errors).
 */

import { Info, CheckCircle, XCircle, AlertTriangle, Play, CheckCheck } from 'lucide-react'
import { maskBrand } from '../../utils/brand'

const SUBTYPE_CONFIG = {
  phase_started: {
    icon: Play,
    bgClass: 'bg-info-soft border-info-line',
    iconClass: 'text-info',
    textClass: 'text-info'
  },
  phase_completed: {
    icon: CheckCheck,
    bgClass: 'bg-success-soft border-success-line',
    iconClass: 'text-success',
    textClass: 'text-success'
  },
  approved: {
    icon: CheckCircle,
    bgClass: 'bg-success-soft border-success-line',
    iconClass: 'text-success',
    textClass: 'text-success'
  },
  rejected: {
    icon: XCircle,
    bgClass: 'bg-danger-soft border-danger-line',
    iconClass: 'text-danger',
    textClass: 'text-danger'
  },
  error: {
    icon: AlertTriangle,
    bgClass: 'bg-danger-soft border-danger-line',
    iconClass: 'text-danger',
    textClass: 'text-danger'
  },
  param_degraded: {
    icon: AlertTriangle,
    bgClass: 'bg-warning-soft border-warning-line',
    iconClass: 'text-warning',
    textClass: 'text-warning'
  },
  default: {
    icon: Info,
    bgClass: 'bg-paper border-hairline',
    iconClass: 'text-ash',
    textClass: 'text-graphite'
  }
}

export default function SystemMessage({ message }) {
  const { formatDate } = useLocaleFormat()
  const t = useTranslation()
  const subtype = message.subtype === 'approval_result'
    ? (['approved', 'rejected'].includes(message.data?.result) ? message.data.result : 'default')
    : message.subtype
  const config = SUBTYPE_CONFIG[subtype] || SUBTYPE_CONFIG.default
  const Icon = config.icon
  
  const timestamp = message.created_at
    ? formatDate(message.created_at, { timeStyle: 'medium' })
    : null

  const data = message.data
  const detailText = data == null
    ? null
    : typeof data === 'string'
      ? maskBrand(data)
      : maskBrand(data.detail || data.error || JSON.stringify(data, null, 2))
  const detailMeta = data && typeof data === 'object'
    ? maskBrand([data.error_type, data.node_id].filter(Boolean).join(' · '))
    : null

  return (
    <div className={`flex items-start gap-3 p-3 rounded-lg border ${config.bgClass}`}>
      <Icon className={`w-4 h-4 mt-0.5 flex-shrink-0 ${config.iconClass}`} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className={`text-sm ${config.textClass}`}>
            {maskBrand(message.content)}
          </span>
          {timestamp && (
            <span className="text-xs text-ash">{timestamp}</span>
          )}
        </div>
        {message.subtype === 'error' && detailText && (
          <details className="mt-2">
            <summary className="text-xs text-ash cursor-pointer hover:text-ink">
              {t('projects.tabs.details')}
            </summary>
            {detailMeta && (
              <div className="mt-1 text-xs text-ash">{detailMeta}</div>
            )}
            <pre className="mt-1 text-xs text-danger bg-danger-soft p-2 rounded overflow-auto max-h-32 whitespace-pre-wrap break-words">
              {detailText}
            </pre>
          </details>
        )}
      </div>
    </div>
  )
}
