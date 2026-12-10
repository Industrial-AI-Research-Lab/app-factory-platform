import { useTranslation } from '../localization/useTranslation'
import { useErrorMessage } from '../localization/useErrorMessage'
import { useState } from 'react'
import { RefreshCw, Loader, CheckCircle, XCircle, Server, Cloud } from 'lucide-react'
import { apiFetch, createApiError } from '../utils_api'
import { maskBrand } from '../utils/brand'
import { recoveryBannerMessage, recoveryOutcome } from '../utils/recoveryMessage'

export default function RecoveryBanner({ project, onRecoveryComplete }) {
  const t = useTranslation()
  const errorMessage = useErrorMessage()
  const [recovering, setRecovering] = useState(false)
  const [recoveryResult, setRecoveryResult] = useState(null)
  const [error, setError] = useState(null)

  if (!project) return null

  // Active GET path historically only set needs_recovery; lazy load sets
  // needs_container_recovery. Session lockout after failed /recover uses either.
  const needsContainerRecovery = Boolean(
    project.needs_container_recovery || project.needs_recovery
  )
  const needsDeploymentRecovery = project.needs_deployment_recovery
  const artifactCount = project.artifact_count || 0

  // No recovery needed
  if (!needsContainerRecovery && !needsDeploymentRecovery) return null

  const handleContainerRecovery = async () => {
    setRecovering(true)
    setError(null)
    setRecoveryResult(null)

    try {
      const res = await apiFetch(`/projects/${project.project_id}/recover`, {
        method: 'POST',
      })
      const data = await res.json()
      if (!res.ok) throw createApiError(res.status, data)

      const outcome = recoveryOutcome(data)
      if (!outcome.success) {
        setError({ message: outcome.error, code: data.code, params: data.params })
      } else {
        setRecoveryResult({ success: true, data })
        if (data.status === 'ready' && onRecoveryComplete) {
          setTimeout(() => onRecoveryComplete(), 1500)
        }
      }
    } catch (err) {
      setError(err)
    } finally {
      setRecovering(false)
    }
  }

  const handleRedeployment = async () => {
    // TODO: Implement redeployment trigger
    // For now, just inform the user
    alert(t('projectMisc.recovery.useChat'))
  }

  return (
    <div className="mb-4 space-y-3">
      {/* Container Recovery Banner */}
      {needsContainerRecovery && !recoveryResult?.success && (
        <div className="p-4 rounded-lg border border-warning-line bg-warning-soft">
          <div className="flex items-start gap-3">
            <Server className="w-5 h-5 text-warning flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-warning mb-1">
                {t('projectsUi.recoveryBanner.projectEnvironmentNeedsRecovery')}
              </div>
              <div className="text-xs text-warning mb-3">
                {artifactCount > 0 ? (
                  t('projectMisc.recovery.saved', { total: artifactCount })
                ) : (
                  <>{t('projectsUi.recoveryBanner.yourContainerEnvironmentIsNotAvailableWeCanCreateA')}</>
                )}
              </div>
              
              {error && (
                <div className="text-xs text-danger mb-2 flex items-center gap-1">
                  <XCircle className="w-3 h-3" />
                  <div role="alert">
                    <p>{errorMessage(error, 'projectMisc.recovery.failed')}</p>
                    {error.message && <details><summary>{t('common.technicalDetails')}</summary>{maskBrand(error.message)}</details>}
                  </div>
                </div>
              )}
              
              <button
                onClick={handleContainerRecovery}
                disabled={recovering}
                className="inline-flex items-center gap-1.5 bg-action hover:bg-action-hover disabled:bg-mist disabled:text-ash disabled:cursor-not-allowed text-action-fg text-xs px-3 py-1.5 rounded transition-colors"
              >
                {recovering ? (
                  <>
                    <Loader className="w-3 h-3 animate-spin" />
                    <span>{t('projectsUi.recoveryBanner.recovering')}</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3 h-3" />
                    <span>{t('projectsUi.recoveryBanner.restoreEnvironment')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Recovery Success Banner */}
      {recoveryResult?.success && (
        <div className="p-4 rounded-lg border border-success-line bg-success-soft">
          <div className="flex items-start gap-3">
            <CheckCircle className="w-5 h-5 text-success flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-success mb-1">
                {t('projectsUi.recoveryBanner.recoveryComplete')}
              </div>
              <div className="text-xs text-success">
                {maskBrand(recoveryBannerMessage(recoveryResult.data, t))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Deployment Recovery Banner */}
      {needsDeploymentRecovery && (
        <div className="p-4 rounded-lg border border-info-line bg-info-soft">
          <div className="flex items-start gap-3">
            <Cloud className="w-5 h-5 text-info flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-info mb-1">
                {t('projectsUi.recoveryBanner.deploymentUnavailable')}
              </div>
              <div className="text-xs text-info mb-3">
                {t('projectsUi.recoveryBanner.yourPreviousDeploymentIsNoLongerAccessibleWouldYouLike')}
              </div>
              
              <button
                onClick={handleRedeployment}
                className="inline-flex items-center gap-1.5 bg-action hover:bg-action-hover text-action-fg text-xs px-3 py-1.5 rounded transition-colors"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{t('projectsUi.recoveryBanner.redeploy')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
