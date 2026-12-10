import { parseTimestamp } from '../utils_time.js'

export function formatDate(locale, value, options) {
  const date = parseTimestamp(value)
  return date ? date.toLocaleString(locale, options) : ''
}

export function formatNumber(locale, value, options) {
  return Number.isFinite(value) ? new Intl.NumberFormat(locale, options).format(value) : ''
}
