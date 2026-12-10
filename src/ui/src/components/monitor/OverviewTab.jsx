import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { ExternalLink, Terminal } from 'lucide-react'
import { useState } from 'react'
import { apiFetch, readApiError } from '../../utils_api'
import { notify } from '../../utils_notify'
import { maskBrand } from '../../utils/brand'

export default function OverviewTab({ project }) {
  const t = useTranslation()
  const { formatNumber } = useLocaleFormat()
  if (!project) return null

  const unavailable = t('projectsUi.overviewTab.notAvailable')
  const phase = project.current_phase
  const phaseLabel = phase ? t(`projects.phases.${phase}`, { defaultValue: maskBrand(phase) }) : unavailable
  const deployments = Array.isArray(project.deployments) ? project.deployments : []
  const latest = deployments.length ? deployments[deployments.length - 1] : null

  return (
    <div>
      {/* Project Status */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="bg-paper border border-hairline rounded-lg p-6">
          <h3 className="text-sm font-medium text-ash mb-1">{t('projectsUi.overviewTab.status')}</h3>
          <p className="text-2xl font-semibold text-ink">{t(`projects.status.${project.status}`, { defaultValue: project.status || t('projectsUi.shared.unknown') })}</p>
        </div>
        <div className="bg-paper border border-hairline rounded-lg p-6">
          <h3 className="text-sm font-medium text-ash mb-1">{t('projectsUi.overviewTab.phase')}</h3>
          <p className="text-2xl font-semibold text-ink">{phaseLabel}</p>
        </div>
        <div className="bg-paper border border-hairline rounded-lg p-6">
          <h3 className="text-sm font-medium text-ash mb-1">{t('projectsUi.overviewTab.artifacts')}</h3>
          <p className="text-2xl font-semibold text-ink">{formatNumber(project.artifacts?.length || 0)}</p>
        </div>
      </div>

      {/* Container Info */}
      {project.environment_id && (
        <div className="bg-paper border border-hairline rounded-lg p-6">
          <h3 className="text-lg font-semibold text-ink mb-4">{t('projectsUi.overviewTab.containerEnvironment')}</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className="text-sm text-ash">{t('projectsUi.overviewTab.environmentId')}</div>
              <div className="text-ink font-mono">{project.environment_id}</div>
            </div>
          </div>
        </div>
      )}

      {/* Deployments */}
      <div className="bg-paper border border-hairline rounded-lg p-6 mt-6">
        <h3 className="text-lg font-semibold text-ink mb-3">{t('projectsUi.overviewTab.deployments')}</h3>
        <p className="text-sm text-graphite mb-3">
          {t('projectsUi.overviewTab.overallDeployStatus')}{' '}<span className="font-mono text-xs">{deployStatus(t, project.deploy_status || 'not_started')}</span>
        </p>
        {!deployments.length ? (
          <p className="text-sm text-ash">{t('projectsUi.overviewTab.noDeploymentsRecordedYet')}</p>
        ) : (
          <DeploymentDetails projectId={project.project_id} latest={latest} deployments={deployments} />
        )}
      </div>
    </div>
  )
}

function deployStatus(t, status) {
  return t(`projectsUi.deployStatus.${status}`, { defaultValue: status || t('projectsUi.shared.unknown') })
}

function DeploymentDetails({ projectId, latest, deployments }) {
  const t = useTranslation()
  const { formatDate } = useLocaleFormat()
  const [adminKey, setAdminKey] = useState('')
  const [busy, setBusy] = useState(false)
  const ingressHost = latest?.ingress_host || latest?.host || ''
  const health = latest?.health || {}
  const healthStatus = health.status || 'unknown'
  const healthDetails = health.details || ''
  const status = latest?.status || 'unknown'
  const updatedAt = latest?.updated_at || latest?.created_at || ''
  const url = ingressHost ? `https://${ingressHost}/` : null

  const latestId = latest?.deployment_id || ''
  const buildSteps = Array.isArray(latest?.build_steps) ? latest.build_steps : null
  const diagnostics = latest?.diagnostics || null

  const canRetry = latestId && String(status).toLowerCase() === 'failed'

  const doRetry = async () => {
    if (!latestId) return
    if (!adminKey) {
      notify({ titleKey: 'projectsUi.overviewTab.missingAdminKey', messageKey: 'projectsUi.overviewTab.setAdminKey', variant: 'warning', ttl: 4500 })
      return
    }
    setBusy(true)
    try {
      const resp = await apiFetch(`/admin/projects/${projectId}/deployments/${latestId}/retry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Deploy-Admin-Key': adminKey },
        body: JSON.stringify({})
      })
      if (!resp.ok) throw await readApiError(resp)
      notify({ titleKey: 'projectsUi.overviewTab.retryStarted', variant: 'success', ttl: 3000 })
    } catch (e) {
      notify({ titleKey: 'projectsUi.overviewTab.retryFailed', error: e, variant: 'error', ttl: 7000 })
    } finally {
      setBusy(false)
    }
  }

  const doRollback = async (targetId) => {
    if (!targetId) return
    if (!adminKey) {
      notify({ titleKey: 'projectsUi.overviewTab.missingAdminKey', messageKey: 'projectsUi.overviewTab.setAdminKey', variant: 'warning', ttl: 4500 })
      return
    }
    setBusy(true)
    try {
      const resp = await apiFetch(`/admin/projects/${projectId}/deployments/${targetId}/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Deploy-Admin-Key': adminKey },
        body: JSON.stringify({})
      })
      if (!resp.ok) throw await readApiError(resp)
      notify({ titleKey: 'projectsUi.overviewTab.rollbackStarted', variant: 'success', ttl: 3000 })
    } catch (e) {
      notify({ titleKey: 'projectsUi.overviewTab.rollbackFailed', error: e, variant: 'error', ttl: 7000 })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm text-ink">
        <span className="text-ash">{t('projectsUi.overviewTab.latestDeploymentStatus')}</span>
        <span className="font-mono text-xs px-2 py-0.5 rounded bg-mist border border-hairline">{deployStatus(t, status)}</span>
        {updatedAt && <span className="text-xs text-ash">{t('projectsUi.overviewTab.updated')}{' '}{formatDate(updatedAt)}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-ink">
        <span className="text-ash">{t('projectsUi.overviewTab.health')}</span>
        <span className="font-mono text-xs px-2 py-0.5 rounded bg-mist border border-hairline">{deployStatus(t, healthStatus)}</span>
        {healthDetails && (
          <span className="text-xs text-ash truncate max-w-xs" title={maskBrand(healthDetails)}>{maskBrand(healthDetails)}</span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-ink">
        <span className="text-ash">{t('projectsUi.overviewTab.domain')}</span>
        {url ? (
          <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-info hover:text-info/80 underline text-xs">
            {t('projectsUi.approvalCardV2.openDeployment')}{' '}<ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        ) : (
          <span className="text-ash text-xs">{t('projectsUi.overviewTab.notAvailable')}</span>
        )}
      </div>
      <div className="mt-4 border-t border-hairline pt-3">
        <div className="text-xs font-semibold text-ash mb-2">{t('projectsUi.overviewTab.deploymentHistory')}</div>
        <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
          {deployments.slice().reverse().map((d, idx) => {
            const host = d.ingress_host || d.host || ''
            const histUrl = host ? `https://${host}/` : null
            const isSucceeded = String(d.status || '').toLowerCase() === 'succeeded'
            return (
              <div key={d.deployment_id || idx} className="flex flex-wrap items-center gap-2 text-xs text-graphite">
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-mist border border-hairline">{deployStatus(t, d.status)}</span>
                {d.created_at && <span className="text-ash">{formatDate(d.created_at)}</span>}
                {histUrl && (
                  <a href={histUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-info hover:text-info/80 underline">
                    {t('projectsUi.shared.open')}{' '}<ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
                {isSucceeded && d.deployment_id && (
                  <button
                    onClick={() => doRollback(d.deployment_id)}
                    disabled={busy || !adminKey}
                    className="text-xs px-2 py-0.5 rounded bg-paper border border-hairline hover:bg-mist-soft disabled:bg-mist disabled:border-transparent disabled:text-ash text-ink"
                    title={t('projectsUi.overviewTab.rollbackToThisDeployment')}
                  >
                    {t('projectsUi.overviewTab.rollback')}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
