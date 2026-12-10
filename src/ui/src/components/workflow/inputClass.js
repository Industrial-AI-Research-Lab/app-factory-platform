const INPUT =
  'w-full px-2 py-1.5 bg-paper border rounded text-sm text-ink focus:outline-none focus:ring-1 focus:ring-ink disabled:opacity-50'

export function inputClass(issues) {
  return `${INPUT} ${issues.length ? 'border-danger-line ring-1 ring-danger/40' : 'border-hairline'}`
}
