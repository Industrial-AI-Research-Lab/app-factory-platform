import { ChevronDown, ExternalLink, RefreshCw, RotateCcw, Square, XCircle } from 'lucide-react'
import Button from '../ui/Button'
import Menu from '../ui/Menu'
import { canRestart } from '../../utils/restartProject.js'
import { useTranslation } from '../../localization/useTranslation'

export default function ProjectActions({
  state,
  project,
  viewer,
  restarting = false,
  appUrl,
  onStop,
  onStopAndRevert,
  onCancel,
  onRunAgain,
  onRevert,
}) {
  const t = useTranslation()
  if (state === 'loading') return null

  const restartAllowed = canRestart(project, viewer)
  const openApp = appUrl && (
    <Button as="a" variant="secondary" href={appUrl} target="_blank" rel="noopener noreferrer">
      <ExternalLink aria-hidden="true" />
      {t('projects.openApp')}
    </Button>
  )
  // Run again starts a copy of the project, so it is offered while the original still runs.
  const runAgain = (
    <Button
      variant={state === 'failed' ? 'primary' : 'secondary'}
      onClick={onRunAgain}
      disabled={restarting || !restartAllowed}
      title={restartAllowed ? undefined : t('projects.restartDenied')}
    >
      <RefreshCw aria-hidden="true" />
      {t('projects.runAgain')}
    </Button>
  )

  if (state === 'running' || state === 'waiting') {
    return (
      <>
        {openApp}
        <Menu
          trigger={
            <Button variant="secondary">
              <Square aria-hidden="true" />
              {t('projects.stop')}
              <ChevronDown aria-hidden="true" />
            </Button>
          }
          items={[
            { label: t('projects.stop'), icon: Square, onSelect: onStop },
            { label: t('projects.stopRevert'), icon: RotateCcw, onSelect: onStopAndRevert },
            { label: t('projects.cancelRun'), icon: XCircle, onSelect: onCancel, destructive: true },
          ]}
        />
        {runAgain}
      </>
    )
  }

  return (
    <>
      {openApp}
      {runAgain}
      <Button variant="ghost" onClick={onRevert}>
        <RotateCcw aria-hidden="true" />
        {t('projects.revertLastMessage')}
      </Button>
    </>
  )
}
