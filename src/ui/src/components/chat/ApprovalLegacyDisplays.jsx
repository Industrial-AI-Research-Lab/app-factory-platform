import {useState} from 'react'
import {AlertTriangle, CheckCircle, ExternalLink} from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import {postApprovalDecision} from '../../utils/approvalDecision'
import {maskBrand, remarkMaskBrand} from '../../utils/brand'

import {useTranslation} from '../../localization/useTranslation'
import {apiRepairDetail} from '../../localization/apiError'
import {readApiError} from '../../utils_api'
import {notify} from '../../utils_notify'

export function HitlCard({ message, projectId, refetchMessages }) {
  const t = useTranslation()
  const [answer, setAnswer] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async () => {
    if (!answer.trim() || submitting) return
    setSubmitting(true)
    try {
      const response = await postApprovalDecision({
        projectId, approvalId: message.data?.approval_id,
        body: { approved: true, feedback: answer.trim(), expected_data: message.data },
      })
      if (!response.ok) throw await readApiError(response)
      if (refetchMessages) refetchMessages()
    } catch (error) {
      const reason = apiRepairDetail(error, 404, 409)
      notify({
        titleKey: 'projectsUi.input.sendFailed', message: reason, error: reason ? undefined : error,
        variant: 'error', ttl: 6000,
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="rounded-xl p-6 border bg-info-soft border-info-line">
      <div className="flex items-center gap-2 mb-4">
        <AlertTriangle className="w-5 h-5 text-info" />
        <h3 className="text-base font-semibold text-info">{t('projectsUi.approvalCardV2.agentQuestion')}</h3>
      </div>

      <div className="text-sm text-ink mb-5 prose max-w-none">
        <ReactMarkdown remarkPlugins={[remarkMaskBrand]}>{message.data?.question || message.content || ''}</ReactMarkdown>
      </div>

      <textarea
        className="w-full bg-paper border border-control-line rounded-lg p-3 text-sm text-ink resize-none mb-3"
        rows={3}
        placeholder={t('projectsUi.approvalCardV2.typeYourAnswer')}
        value={answer}
        onChange={e => setAnswer(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSubmit()
        }}
        disabled={submitting}
      />

      <button
        onClick={handleSubmit}
        disabled={!answer.trim() || submitting}
        className="w-full inline-flex items-center justify-center gap-2 bg-action hover:bg-action-hover disabled:opacity-50 disabled:cursor-not-allowed text-action-fg px-4 py-2.5 rounded-lg font-medium transition-colors"
      >
        <CheckCircle className="w-4 h-4" />
        {submitting ? t('projectsUi.approvalCardV2.sending') : t('projectsUi.approvalCardV2.submitAnswer')}
      </button>
    </div>
  )
}

export function DeployDisplay({ data }) {
  const t = useTranslation()
  return (
    <div className="space-y-2 text-sm text-ink">
      <div className="flex flex-wrap gap-2 items-center">
        <span className="text-ash">{t('projectsUi.approvalCardV2.deploySlug')}</span>
        <span className="font-mono text-xs">
          {String(data.deploy_slug || data.slug || '') || 'n/a'}
        </span>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <span className="text-ash">{t('projectsUi.approvalCardV2.namespace')}</span>
        {/* Real k8s namespace prod_deploy.py/local_deploy.py/service.py actually
            deploy to (same fallback default, "AppFactory-apps") — an operator
            reads this to `kubectl -n <namespace>` the running pods, so it must
            match the real target, not a masked display name. */}
        <span>{data.target_namespace || 'AppFactory-apps'}</span>
      </div>
      {data.deploy_mode && (
        <div className="flex flex-wrap gap-2 items-center">
          <span className="text-ash">{t('projectsUi.approvalCardV2.mode')}</span>
          <span className="uppercase">{String(data.deploy_mode)}</span>
        </div>
      )}
      {data.status && (
        <div className="flex flex-wrap gap-2 items-center">
          <span className="text-ash">{t('projectsUi.approvalCardV2.status')}</span>
          <span className="font-mono text-xs px-2 py-0.5 rounded bg-mist border border-hairline">
            {t(`projectsUi.deployStatus.${data.status}`, { defaultValue: String(data.status) })}
          </span>
        </div>
      )}
      {data.url && (
        <div className="flex flex-wrap gap-2 items-center">
          <span className="text-ash">URL:</span>
          <a
            href={data.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-info hover:decoration-2 underline text-xs"
          >
            {t('projectsUi.approvalCardV2.openDeployment')}{' '}<ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
      )}
      {data.error && (
        <div className="flex flex-col gap-1 text-xs text-danger bg-danger-soft border border-danger-line rounded p-2">
          <span className="font-semibold text-danger">{t('projectsUi.approvalCardV2.error')}</span>
          <span className="break-words">
            {maskBrand(typeof data.error === 'string'
              ? data.error
              : (data.error.message || JSON.stringify(data.error).slice(0, 400)))}
          </span>
        </div>
      )}
    </div>
  )
}
