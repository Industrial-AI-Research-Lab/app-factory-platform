import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useAuth } from '../hooks/useAuth.jsx'
import { apiFetch } from '../utils_api.js'
import { AUTH_REQUEST_TIMEOUT_MS, getAuthSession } from '../utils_auth.js'
import { createAccountPreferences, usesDevicePreferences } from './accountPreferences.js'
import { DEFAULT_PREFERENCES, THEME_COLOR_SCHEMES, isPreference, normalizePreferences, resolveBrowserLocale } from './preferenceValues.js'

const GUEST_KEY = 'appfactory:guest-preferences'
const GUEST_FIELDS = Object.keys(DEFAULT_PREFERENCES)
const guestFieldKey = field => `${GUEST_KEY}:${field}`
const DARK_QUERY = '(prefers-color-scheme: dark)'
const INACTIVE = { ...DEFAULT_PREFERENCES, canWrite: false, canSelectWarm: false, canRetry: false, status: 'idle' }
const noop = () => {}
const emptySubscribe = () => noop
const getInactiveSnapshot = () => INACTIVE
const PreferencesContext = createContext({
  ...INACTIVE,
  blocked: false,
  resolvedLocale: 'en',
  resolvedTheme: 'light',
  deviceLocale: 'en',
  deviceTheme: 'light',
  setLocale: noop,
  setTheme: noop,
  retry: noop,
})

function readGuest() {
  try {
    const storage = window.localStorage
    let legacy
    try {
      legacy = JSON.parse(storage.getItem(GUEST_KEY))
    } catch {
      legacy = null
    }
    return Object.fromEntries(GUEST_FIELDS
      .map(field => {
        const stored = storage.getItem(guestFieldKey(field))
        const value = stored === 'null' ? null : stored
        return [field, stored !== null && isPreference(field, value) ? value : legacy?.[field]]
      })
      .filter(([field, value]) => isPreference(field, value)))
  } catch {
    return {}
  }
}

function writeGuest(field, value) {
  try {
    window.localStorage.setItem(guestFieldKey(field), String(value))
  } catch {
    // The selection still works for the current page when storage is unavailable.
  }
}

function browserLocale() {
  return resolveBrowserLocale(globalThis.navigator)
}

function useDevicePreferences() {
  const [locale, setLocale] = useState(browserLocale)
  const [dark, setDark] = useState(() => globalThis.window?.matchMedia?.(DARK_QUERY)?.matches ?? false)

  useEffect(() => {
    const query = window.matchMedia?.(DARK_QUERY)
    const updateLocale = () => setLocale(browserLocale())
    const updateTheme = () => setDark(query?.matches ?? false)
    window.addEventListener('languagechange', updateLocale)
    if (query?.addEventListener) query.addEventListener('change', updateTheme)
    else query?.addListener?.(updateTheme)
    updateLocale()
    updateTheme()
    return () => {
      window.removeEventListener('languagechange', updateLocale)
      if (query?.removeEventListener) query.removeEventListener('change', updateTheme)
      else query?.removeListener?.(updateTheme)
    }
  }, [])

  return { locale, theme: dark ? 'dark' : 'light' }
}

export function PreferencesProvider({ children }) {
  const { session, token, user } = useAuth()
  const [guest, setGuest] = useState(readGuest)
  const device = useDevicePreferences()
  const deviceOnly = usesDevicePreferences(user)
  const useBrowserChoices = !token || deviceOnly

  const account = useMemo(() => {
    if (!user || deviceOnly) return null
    return createAccountPreferences(user, (path, options) => apiFetch(path, {
      ...options,
      signal: AbortSignal.timeout(AUTH_REQUEST_TIMEOUT_MS),
    }, { session, redirectOnAuthFailure: false }), () => getAuthSession() === session)
  }, [deviceOnly, session, user])

  const accountSnapshot = useSyncExternalStore(
    account?.subscribe ?? emptySubscribe,
    account?.getSnapshot ?? getInactiveSnapshot,
    account?.getSnapshot ?? getInactiveSnapshot,
  )

  const defaults = deviceOnly ? normalizePreferences(user.preferences) : DEFAULT_PREFERENCES
  const snapshot = useBrowserChoices
    ? { ...INACTIVE, ...defaults, ...guest, canWrite: true, canSelectWarm: true }
    : accountSnapshot
  const resolvedLocale = snapshot.locale ?? device.locale
  const theme = token && !user ? (guest.theme ?? DEFAULT_PREFERENCES.theme) : snapshot.theme
  const resolvedTheme = theme === 'system' ? device.theme : theme

  useLayoutEffect(() => {
    const root = document.documentElement
    root.lang = resolvedLocale
    root.dataset.theme = resolvedTheme
    const colorScheme = document.querySelector('meta[name="color-scheme"]')
    if (colorScheme) colorScheme.content = THEME_COLOR_SCHEMES[resolvedTheme]
  }, [resolvedLocale, resolvedTheme])

  useEffect(() => {
    const updateGuest = ({ key }) => {
      if (key === null || key === GUEST_KEY || GUEST_FIELDS.some(field => key === guestFieldKey(field))) {
        setGuest(readGuest())
      }
    }
    window.addEventListener('storage', updateGuest)
    return () => window.removeEventListener('storage', updateGuest)
  }, [])

  const setPreference = useCallback((field, value) => {
    if (getAuthSession() !== session || !isPreference(field, value)) return
    if (!useBrowserChoices) return account?.set(field, value)
    writeGuest(field, value)
    setGuest(previous => ({ ...previous, [field]: value }))
  }, [account, session, useBrowserChoices])

  return (
    <PreferencesContext.Provider value={{
      ...snapshot,
      blocked: Boolean(account && !snapshot.canWrite),
      resolvedLocale,
      resolvedTheme,
      deviceLocale: device.locale,
      deviceTheme: device.theme,
      setLocale: value => setPreference('locale', value),
      setTheme: value => setPreference('theme', value),
      retry: account?.retry ?? noop,
    }}>
      {children}
    </PreferencesContext.Provider>
  )
}

export function usePreferences() {
  return useContext(PreferencesContext)
}
