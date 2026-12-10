import { maskBrand } from '../../utils/brand'
import { useTranslation } from '../../localization/useTranslation'

function mcpScoreLabel(score) {
  const s = Number(score) || 0
  if (s >= 50) return { text: 'High', className: 'text-success bg-success-soft border-success-line' }
  if (s >= 25) return { text: 'Med', className: 'text-warning bg-warning-soft border-warning-line' }
  return { text: 'Low', className: 'text-ash bg-paper border-hairline' }
}

function preflightBadge(status) {
  const s = status || 'ready'
  if (s === 'ready') return { text: 'Ready', className: 'text-success bg-success-soft border-success-line' }
  if (s === 'warnings') return { text: 'Warnings', className: 'text-warning bg-warning-soft border-warning-line' }
  return { text: 'Blocked', className: 'text-danger bg-danger-soft border-danger-line' }
}

function DockerfileCandidateCard({ candidate, selected, onSelect }) {
  const t = useTranslation()
  const badge = mcpScoreLabel(candidate.score)
  const pf = preflightBadge(candidate.preflight_status)
  const issues = candidate.preflight_issues || []

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full text-left rounded-lg border p-3 transition-colors ${
        selected
          ? 'border-violet-line bg-violet-soft ring-1 ring-violet/30'
          : 'border-hairline bg-mist-soft hover:border-ink/20'
      }`}
    >
      <div className="flex items-start gap-2">
        <input
          type="radio"
          readOnly
          checked={selected}
          className="mt-1 accent-ink pointer-events-none"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm text-ink break-all">{maskBrand(candidate.relative_path)}</span>
            <span className={`text-xs font-medium px-1.5 py-0.5 rounded border ${pf.className}`}>
              {pf.text}
            </span>
            <span className={`text-xs font-medium px-1.5 py-0.5 rounded border ${badge.className}`}>
              {t('adminUi.score')} {candidate.score}
            </span>
          </div>
          <p className="mt-1 text-xs text-ash">
            {t('adminUi.context')} <span className="font-mono text-ash">{maskBrand(candidate.context_dir) || '.'}</span>
            {candidate.expose_ports?.length > 0 && (
              <span>
                {' · '}{t('adminUi.exposeHint')} {candidate.expose_ports.join(', ')}
              </span>
            )}
            {candidate.suggested_mode && (
              <span className="text-ash">
                {' · '}{t('adminUi.refMode')} {candidate.suggested_mode}
              </span>
            )}
          </p>
          {candidate.hints?.length > 0 && (
            <p className="mt-1 text-xs text-ash">{maskBrand(candidate.hints.join(' · '))}</p>
          )}
          {issues.length > 0 && (
            <ul className="mt-2 space-y-1">
              {issues.slice(0, 3).map((issue, idx) => (
                <li
                  key={`${issue.code}-${idx}`}
                  className={`text-xs leading-snug ${
                    issue.severity === 'error' ? 'text-danger' : 'text-warning'
                  }`}
                >
                  {maskBrand(issue.message)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </button>
  )
}

export default function McpZipDockerfileList({ candidates, selectedPath, onSelect }) {
  const t = useTranslation()
  if (!candidates?.length) {
    return (
      <p className="text-xs text-ash py-2">
        {t('adminUi.noDockerfileFoundYetUploadAZip')}
      </p>
    )
  }

  return (
    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
      {candidates.map(c => (
        <DockerfileCandidateCard
          key={c.relative_path}
          candidate={c}
          selected={selectedPath === c.relative_path}
          onSelect={() => onSelect(c.relative_path)}
        />
      ))}
    </div>
  )
}
