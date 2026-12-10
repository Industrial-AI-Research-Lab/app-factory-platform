export default function Switch({ checked, onChange, label, disabled }) {
  return <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
      checked ? 'border-ink bg-ink text-ink-fg' : 'border-control-line bg-paper text-ash'
    }`}
  >
    <span aria-hidden="true" className={`inline-block size-4 rounded-full bg-current transition-transform ${checked ? 'translate-x-4' : 'translate-x-0.5'}`} />
  </button>
}
