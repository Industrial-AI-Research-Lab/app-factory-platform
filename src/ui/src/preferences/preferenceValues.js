import { DEFAULT_LOCALE, LOCALE_TAGS, matchBrowserLocale } from '../localization/localeCatalog.js'

export const DEFAULT_PREFERENCES = Object.freeze({ locale: null, theme: 'system' })
export const THEME_COLOR_SCHEMES = Object.freeze({ system: null, light: 'light', dark: 'dark', warm: 'light' })

const validators = {
  locale: value => value === null || LOCALE_TAGS.includes(value),
  theme: value => typeof value === 'string' && Object.hasOwn(THEME_COLOR_SCHEMES, value),
}

export function isPreference(field, value) {
  return Object.hasOwn(validators, field) && validators[field](value)
}

export function normalizePreferences(value) {
  return {
    locale: isPreference('locale', value?.locale) ? value.locale : DEFAULT_PREFERENCES.locale,
    theme: isPreference('theme', value?.theme) ? value.theme : DEFAULT_PREFERENCES.theme,
  }
}

export function resolveBrowserLocale(navigator) {
  const languages = navigator?.languages
  const preferred = Array.isArray(languages) && languages.length ? languages : [navigator?.language]
  for (const tag of preferred) {
    const locale = matchBrowserLocale(tag)
    if (locale) return locale
  }
  return DEFAULT_LOCALE
}
