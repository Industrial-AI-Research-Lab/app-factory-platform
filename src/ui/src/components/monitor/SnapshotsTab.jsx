import { useTranslation } from '../../localization/useTranslation'
import { useErrorMessage } from '../../localization/useErrorMessage'
import { useLocaleFormat } from '../../localization/useLocaleFormat'
import { useState } from 'react'
import { Activity, Loader } from 'lucide-react'
import { apiJson } from '../../utils_api'
import { maskBrand } from '../../utils/brand'

export default function SnapshotsTab({ projectId, onRevertToSnapshot, onStopAndRevertPreviousUserAction }) {
  const t = useTranslation()
  const errorMessage = useErrorMessage()
  const { formatDate } = useLocaleFormat()
  const [snapshots, setSnapshots] = useState([])
  const [snapshotsLoading, setSnapshotsLoading] = useState(false)
  const [error, setError] = useState(null)

  const loadSnapshots = async () => {
    try {
      setSnapshotsLoading(true)
      setError(null)
      const data = await apiJson(`/projects/${projectId}/snapshots?tags=user_action`)
      setSnapshots(Array.isArray(data.snapshots) ? data.snapshots : [])
    } catch (e) {
      setError(e)
    } finally {
      setSnapshotsLoading(false)
    }
  }

  return (
    <div className="bg-paper border border-hairline rounded-lg p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-ink">{t('projects.tabs.snapshots')}</h3>
        <div className="flex gap-2">
          <button
            onClick={loadSnapshots}
            className="inline-flex items-center gap-2 bg-paper border border-hairline hover:bg-mist text-ink text-sm px-3 py-1.5 rounded"
          >
            {snapshotsLoading ? <Loader className="w-4 h-4 animate-spin" /> : <Activity className="w-4 h-4" />}{' '}{t('projectsUi.snapshotsTab.reload')}
          </button>
          <button
            onClick={() => onStopAndRevertPreviousUserAction()}
            className="inline-flex items-center gap-2 bg-action hover:bg-action-hover text-action-fg text-sm px-3 py-1.5 rounded"
          >
            {t('projectsUi.snapshotsTab.stopRevertToPreviousUserAction')}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="mb-4 text-sm text-danger">{errorMessage(error, 'projectsUi.snapshotsTab.loadFailed')}</p>}
      {snapshots.length === 0 ? (error ? null :
        <div className="p-6 bg-mist-soft rounded text-ash">{t('projectsUi.snapshotsTab.noSnapshotsYetClickReloadToFetch')}</div>
      ) : (
        <div className="space-y-2">
          {snapshots.map((s) => (
            <div key={s.id} className="flex items-center justify-between p-3 bg-mist rounded">
              <div className="space-y-0.5">
                <div className="text-ink text-sm font-medium">{maskBrand(s.label) || s.type}</div>
                <div className="text-ash text-xs font-mono">
                  {s.type} • {maskBrand(s.phase) || '—'} • {s.git_commit ? s.git_commit.slice(0,7) : t('projectsUi.snapshotsTab.noCommit')} • {formatDate(s.created_at)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button 
                  onClick={() => onRevertToSnapshot(s.id, false)} 
                  className="bg-action hover:bg-action-hover text-action-fg text-xs px-3 py-1.5 rounded"
                >
                  {t('chat.revert')}
                </button>
                <button 
                  onClick={() => onRevertToSnapshot(s.id, true)} 
                  className="bg-action hover:bg-action-hover text-action-fg text-xs px-3 py-1.5 rounded"
                >
                  {t('projectsUi.snapshotsTab.revertResume')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
