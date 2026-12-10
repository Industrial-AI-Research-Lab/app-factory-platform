export const DEFAULT_LOCALE = 'en'

export const LANGUAGES = Object.freeze([
  { value: 'en', label: 'English', lang: 'en' },
  { value: 'ru', label: 'Русский', lang: 'ru' },
  { value: 'zh-Hans', label: '简体中文', lang: 'zh-Hans' },
])

export const LOCALE_TAGS = Object.freeze(LANGUAGES.map(({ value }) => value))
const browserLocales = LOCALE_TAGS.map((tag) => new Intl.Locale(tag))

export function matchBrowserLocale(tag) {
  if (typeof tag !== 'string') return undefined
  try {
    const requested = new Intl.Locale(tag)
    if (LOCALE_TAGS.includes(requested.baseName)) return requested.baseName
    const { script, region } = requested.maximize()
    return browserLocales.find((locale) => (
      locale.language === requested.language
      && (!locale.script || locale.script === script)
      && (!locale.region || locale.region === region)
    ))?.baseName
  } catch {
    return undefined
  }
}

export function buildCatalog(files) {
  const resources = Object.fromEntries(LOCALE_TAGS.map((tag) => [tag, { translation: {} }]))
  for (const [path, entries] of Object.entries(files)) {
    const locale = path.split('/').at(-1).slice(0, -'.json'.length)
    if (!Object.hasOwn(resources, locale)) continue
    const { translation } = resources[locale]
    for (const [key, value] of Object.entries(entries)) {
      if (Object.hasOwn(translation, key)) throw new Error(`Duplicate translation ${locale} ${key} in ${path}`)
      translation[key] = value
    }
  }
  return resources
}
