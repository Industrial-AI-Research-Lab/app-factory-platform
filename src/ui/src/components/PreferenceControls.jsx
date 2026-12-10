import { Check, ChevronDown, Globe, Loader2, Moon, Sun } from 'lucide-react'
import { usePreferences } from '../preferences/PreferencesProvider'
import { THEME_COLOR_SCHEMES } from '../preferences/preferenceValues.js'
import { useTranslation } from '../localization/useTranslation'
import { DEFAULT_LOCALE, LANGUAGES } from '../localization/localeCatalog.js'
import { Button, Menu } from './ui'

const DEFAULT_LANGUAGE = LANGUAGES.find(({ value }) => value === DEFAULT_LOCALE)
const THEMES = Object.keys(THEME_COLOR_SCHEMES)

function usePreferenceMenus() {
  const {
    locale, theme, resolvedLocale, resolvedTheme, deviceLocale, deviceTheme, canWrite, canSelectWarm, setLocale, setTheme,
  } = usePreferences()
  const t = useTranslation()
  const language = LANGUAGES.find(({ value }) => value === resolvedLocale) || DEFAULT_LANGUAGE
  const browserLanguage = LANGUAGES.find(({ value }) => value === deviceLocale) || DEFAULT_LANGUAGE
  const activeTheme = t(`preferences.${resolvedTheme}`)
  return {
    language,
    activeTheme,
    ThemeIcon: THEME_COLOR_SCHEMES[resolvedTheme] === 'dark' ? Moon : Sun,
    localeGroup: {
      label: t('preferences.language'), value: locale ?? 'browser', disabled: !canWrite,
      onValueChange: (value) => setLocale(value === 'browser' ? null : value),
      options: [
        { value: 'browser', label: t('preferences.browser', { language: browserLanguage.label }) },
        ...LANGUAGES,
      ],
    },
    themeGroup: {
      label: t('preferences.theme'), value: theme, disabled: !canWrite, onValueChange: setTheme,
      options: THEMES.filter(value => value !== 'warm' || canSelectWarm)
        .map(value => ({ value, label: t(`preferences.${value}`, { theme: t(`preferences.${deviceTheme}`) }) })),
    },
  }
}

export function PersonalPreferenceMenu({ trigger }) {
  const { localeGroup, themeGroup } = usePreferenceMenus()
  return <Menu trigger={trigger} radioGroups={[localeGroup, themeGroup]} />
}

export function PreferenceStatus() {
  const { status, canRetry, retry, blocked } = usePreferences()
  const t = useTranslation()
  const failed = status === 'error' || status === 'unconfirmed'
  const message = status === 'idle' ? (blocked ? t('preferences.blocked') : '') : t(`preferences.${status}`)
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-2 empty:hidden">
      <span role="status" className={`inline-flex items-center gap-1.5 text-xs ${message ? '' : 'sr-only'} ${failed ? 'text-danger' : 'text-ash'}`}>
        {status === 'saving' && <Loader2 aria-hidden="true" className="size-3.5 animate-spin motion-reduce:animate-none" />}
        {status === 'saved' && <Check aria-hidden="true" className="size-3.5" />}
        {message}
      </span>
      {canRetry && <Button variant="secondary" size="sm" onClick={retry}>{t('common.retry')}</Button>}
    </div>
  )
}

export default function PreferenceControls() {
  const { language, activeTheme, ThemeIcon, localeGroup, themeGroup } = usePreferenceMenus()
  const t = useTranslation()
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Menu radioGroups={[localeGroup]} trigger={(
        <Button variant="ghost" size="sm" className="min-h-10 px-2" aria-label={t('preferences.languageTrigger', { value: language.label })}>
          <Globe aria-hidden="true" />
          <span lang={language.lang}>{language.label}</span>
          <ChevronDown aria-hidden="true" className="hidden sm:block" />
        </Button>
      )} />
      <Menu radioGroups={[themeGroup]} trigger={(
        <Button variant="ghost" size="sm" className="min-h-10 px-2" aria-label={t('preferences.themeTrigger', { value: activeTheme })}>
          <ThemeIcon aria-hidden="true" />
          {activeTheme}
          <ChevronDown aria-hidden="true" className="hidden sm:block" />
        </Button>
      )} />
    </div>
  )
}
