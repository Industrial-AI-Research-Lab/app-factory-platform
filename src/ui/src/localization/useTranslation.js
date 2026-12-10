import { createInstance } from 'i18next'
import { initReactI18next, useTranslation as useCatalogTranslation } from 'react-i18next'
import { usePreferences } from '../preferences/PreferencesProvider'
import { buildCatalog, DEFAULT_LOCALE, LOCALE_TAGS } from './localeCatalog.js'

const dictionaries = import.meta.glob('./**/*.json', { eager: true, import: 'default' })

const catalog = createInstance().use(initReactI18next)
catalog.init({
  resources: buildCatalog(dictionaries),
  lng: DEFAULT_LOCALE,
  supportedLngs: [...LOCALE_TAGS],
  fallbackLng: DEFAULT_LOCALE,
  load: 'currentOnly',
  keySeparator: false,
  initAsync: false,
  interpolation: { escapeValue: false },
})

export function useTranslation() {
  const { resolvedLocale } = usePreferences()
  return useCatalogTranslation('translation', { i18n: catalog, lng: resolvedLocale }).t
}
