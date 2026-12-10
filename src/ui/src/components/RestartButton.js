import { createElement } from 'react'
import { RefreshCw, RotateCcw } from 'lucide-react'
import { canRestart, restartDisabledReason } from '../utils/restartProject.js'

// createElement, not JSX: `node --test` has no JSX transform, and the tests
// render this component directly.
const VARIANTS = {
  row: {
    icon: RotateCcw,
    iconClassName: 'w-4 h-4',
    buttonClassName:
      'inline-flex items-center gap-1 px-3 py-1 text-xs bg-paper border border-hairline hover:bg-mist-soft disabled:opacity-40 disabled:cursor-not-allowed text-ink rounded',
    renderLabel: (label) => ` ${label}`,
  },
  header: {
    icon: RefreshCw,
    iconClassName: 'w-3 h-3',
    buttonClassName:
      'inline-flex items-center gap-1.5 bg-paper border border-hairline hover:bg-mist-soft text-ink text-xs px-3 py-1.5 rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
    renderLabel: (label) => createElement('span', null, label),
  },
}

export default function RestartButton({ project, user, restarting, onClick, variant = 'row', label = 'Restart', deniedTitle, title: buttonTitle = 'Restart with the same parameters' }) {
  const { icon, iconClassName, buttonClassName, renderLabel } = VARIANTS[variant]
  const disabled = !canRestart(project, user) || restarting
  const reason = restartDisabledReason(project, user)
  const title = reason ? deniedTitle ?? reason : buttonTitle
  return createElement(
    'button',
    { onClick, disabled, title, className: buttonClassName },
    createElement(icon, { className: iconClassName }),
    renderLabel(label)
  )
}
