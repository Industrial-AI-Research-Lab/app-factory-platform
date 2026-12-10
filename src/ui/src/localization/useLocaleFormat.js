import { useMemo } from 'react'
import { usePreferences } from '../preferences/PreferencesProvider'
import { formatDate, formatNumber } from './localeFormat.js'

export function useLocaleFormat() {
  const { resolvedLocale } = usePreferences()
  return useMemo(() => ({
    locale: resolvedLocale,
    formatDate: (value, options) => formatDate(resolvedLocale, value, options),
    formatNumber: (value, options) => formatNumber(resolvedLocale, value, options),
  }), [resolvedLocale])
}
