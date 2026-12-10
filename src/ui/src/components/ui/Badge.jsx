const BASE = 'inline-flex h-5 items-center gap-1 whitespace-nowrap rounded px-2 text-xs [&>svg]:size-3 [&>svg]:shrink-0'

const TONES = {
  neutral: 'bg-mist-soft text-ink',
  info: 'bg-info-soft text-info',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  violet: 'bg-violet-soft text-violet',
}

export default function Badge({ tone = 'neutral', className = '', ...props }) {
  const classes = [BASE, TONES[tone] ?? TONES.neutral, className]
  return <span className={classes.filter(Boolean).join(' ')} {...props} />
}
