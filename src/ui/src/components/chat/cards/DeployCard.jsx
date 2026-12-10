import { useTranslation } from '../../../localization/useTranslation'
import { CheckCircle2, AlertCircle, Rocket, ExternalLink } from 'lucide-react'
import { maskBrand } from '../../../utils/brand'

function normalizeStatus(value) {
  if (!value) return 'unknown'
  return String(value).toLowerCase()
}

function statusTone(status) {
  if (status === 'succeeded' || status === 'success') {
    return {
      text: 'text-success',
      badge: 'bg-success-soft border-success-line text-success',
      icon: <CheckCircle2 className="h-4 w-4 text-success" />,
    }
  }

  if (status === 'failed' || status === 'error') {
    return {
      text: 'text-danger',
      badge: 'bg-danger-soft border-danger-line text-danger',
      icon: <AlertCircle className="h-4 w-4 text-danger" />,
    }
  }

  return {
    text: 'text-ink',
    badge: 'bg-paper border-hairline text-ink',
    icon: <Rocket className="h-4 w-4 text-info" />,
  }
}

export default function DeployCard({ data }) {
  const t = useTranslation()
  const status = normalizeStatus(data?.deploy_status || data?.deployment_status)
  const tone = statusTone(status)
  const url = data?.url
  const error = data?.error
  const recommendation = data?.recommendation
  const needsDelegation = Boolean(data?.needs_delegation)

  return (
    <div className="rounded-xl border border-hairline bg-canvas p-4 space-y-4">
      <div className="flex items-center gap-2">
        {tone.icon}
        <h3 className="text-sm font-semibold text-ink">{t('projectsUi.requirementsDisplay.deployment')}</h3>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-xs text-ash">{t('projectsUi.approvalCardV2.status')}</span>
        <span className={`text-xs px-2 py-0.5 rounded border uppercase tracking-wide ${tone.badge}`}>
          {status}
        </span>
      </div>

      {url && (
        <div className="rounded-lg border border-hairline bg-paper p-3">
          <p className="text-xs text-ash mb-1">URL</p>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center gap-1 text-sm underline ${tone.text}`}
          >
            {t('projectsUi.approvalCardV2.openDeployment')}{' '}<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-danger-line bg-danger-soft p-3">
          <p className="text-xs font-semibold text-danger mb-1">{t('projectsUi.approvalCardV2.error')}</p>
          <p className="text-sm text-danger whitespace-pre-wrap">{maskBrand(String(error))}</p>
        </div>
      )}

      {recommendation && (
        <div className="rounded-lg border border-hairline bg-paper p-3">
          <p className="text-xs font-semibold text-ink mb-1">{t('projectsUi.deployCard.recommendation')}</p>
          <p className="text-sm text-ink whitespace-pre-wrap">{maskBrand(String(recommendation))}</p>
        </div>
      )}

      {needsDelegation && (
        <p className="text-xs text-warning">{t('projectsUi.deployCard.needsDelegationYes')}</p>
      )}

      {!url && !error && !recommendation && !needsDelegation && (
        <p className="text-xs text-ash">{t('projectsUi.deployCard.noAdditionalDeploymentDetails')}</p>
      )}
    </div>
  )
}
