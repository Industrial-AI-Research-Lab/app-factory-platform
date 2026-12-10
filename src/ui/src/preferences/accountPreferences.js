import { isPreference, normalizePreferences } from './preferenceValues.js'

const MAX_CONFLICT_RETRIES = 2
const BLOCKING_CODES = new Set(['preferences_storage_invalid', 'preferences_write_disabled'])

function isVersion(version) {
  return Number.isSafeInteger(version) && version >= 0
}

function isWritableVersion(version) {
  return isVersion(version) && version < Number.MAX_SAFE_INTEGER
}

export function usesDevicePreferences(profile) {
  return profile?.preferences_write_enabled === false && isWritableVersion(profile.preferences?.version)
}

function readPreferences(profile) {
  const { preferences } = profile || {}
  return {
    ...normalizePreferences(preferences),
    version: isVersion(preferences?.version) ? preferences.version : null,
  }
}

export function createAccountPreferences(profile, request, isCurrent) {
  let confirmed = readPreferences(profile)
  let writeEnabled = profile?.preferences_write_enabled === true
  let warmThemeSupported = profile?.preferences_warm_theme_supported === true
  let latest = {}
  let status = 'idle'
  let unconfirmed = false
  let inFlight = false
  let retryable = true
  const listeners = new Set()
  let snapshot = makeSnapshot()

  function canWrite() {
    return writeEnabled && isWritableVersion(confirmed.version)
  }

  function makeSnapshot() {
    const selected = { locale: confirmed.locale, theme: confirmed.theme }
    if (inFlight || unconfirmed) {
      for (const [field, intent] of Object.entries(latest)) selected[field] = intent.value
    }
    const displayedStatus = unconfirmed ? 'unconfirmed' : inFlight ? 'saving' : status
    return {
      ...selected,
      status: displayedStatus,
      canWrite: canWrite(),
      canSelectWarm: warmThemeSupported,
      canRetry: !inFlight && canWrite() && retryable && Object.keys(latest).length > 0
        && ['error', 'unconfirmed'].includes(displayedStatus),
    }
  }

  function publish() {
    if (!isCurrent()) return
    snapshot = makeSnapshot()
    listeners.forEach(listener => listener())
  }

  async function refreshProfile() {
    const response = await request('/auth/me')
    if (!response.ok) throw new Error(`Profile request failed (${response.status})`)
    const profile = await response.json()
    if (!isCurrent()) return

    const preferences = readPreferences(profile)
    writeEnabled = profile?.preferences_write_enabled === true && preferences.version !== null
    warmThemeSupported = profile?.preferences_warm_theme_supported === true
    if (preferences.version !== null && preferences.version > (confirmed.version ?? -1)) {
      confirmed = preferences
    }
  }

  async function patchPreferences(sent) {
    const version = confirmed.version
    const changes = Object.fromEntries(Object.entries(sent).map(([field, intent]) => [field, intent.value]))
    try {
      const response = await request('/auth/me/preferences?supports_warm_theme=true', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expected_version: version, ...changes }),
      })
      if (!isCurrent()) return 'stale'
      if (response.status === 409) return 'conflict'

      const body = await response.json().catch(() => null)
      if (!isCurrent()) return 'stale'
      if (BLOCKING_CODES.has(body?.detail?.code)) {
        writeEnabled = false
        return 'rejected'
      }
      if (response.status === 422 && changes.theme === 'warm' && Array.isArray(body?.detail)
        && body.detail.some(error => error?.type === 'literal_error' && error.input === 'warm'
          && Array.isArray(error.loc) && error.loc.length === 2 && error.loc[0] === 'body' && error.loc[1] === 'theme')) {
        warmThemeSupported = false
        return 'warm_unsupported'
      }
      if (!response.ok && response.status < 500 && response.status !== 408) {
        retryable = response.status === 429
        return 'rejected'
      }
      if (!response.ok || body?.version !== version + 1
        || !isPreference('locale', body.locale) || !isPreference('theme', body.theme)
        || Object.entries(changes).some(([field, value]) => body[field] !== value)) {
        return 'unknown'
      }

      // Older servers report stored Warm as System. A version-checked write without a theme leaves it intact.
      const preserveWarm = confirmed.theme === 'warm' && body.theme === 'system' && !Object.hasOwn(changes, 'theme')
      confirmed = preserveWarm ? { ...body, theme: 'warm' } : body
      for (const [field, intent] of Object.entries(sent)) {
        if (latest[field] === intent) delete latest[field]
      }
      return 'confirmed'
    } catch {
      return 'unknown'
    }
  }

  async function save(reload) {
    inFlight = true
    publish()
    let warmRejected = false
    try {
      if (reload) await refreshProfile()
      let conflicts = 0
      while (isCurrent() && canWrite() && Object.keys(latest).length) {
        if (!warmThemeSupported && latest.theme?.value === 'warm') {
          delete latest.theme
          warmRejected = true
          if (!Object.keys(latest).length) {
            unconfirmed = false
            break
          }
          publish()
        }
        const result = await patchPreferences({ ...latest })
        if (!isCurrent()) return
        if (result === 'warm_unsupported') continue
        if (result === 'confirmed') {
          conflicts = 0
          unconfirmed = false
        } else if (result === 'conflict' && conflicts < MAX_CONFLICT_RETRIES) {
          conflicts += 1
          await refreshProfile()
        } else {
          if (result === 'unknown') unconfirmed = true
          break
        }
        if (canWrite()) publish()
      }
    } catch {
      // A failed profile read leaves the pending intents available for manual retry.
    } finally {
      inFlight = false
      if (!canWrite() || !retryable) unconfirmed = false
      status = warmRejected || Object.keys(latest).length ? 'error' : 'saved'
      publish()
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set(field, value) {
      if (!isCurrent() || !canWrite() || !isPreference(field, value)) return
      if (field === 'theme' && value === 'warm' && !warmThemeSupported) return
      latest[field] = { value }
      retryable = true
      if (inFlight || unconfirmed) return publish()
      return save(status === 'error')
    },
    retry() {
      if (isCurrent() && snapshot.canRetry) return save(true)
    },
  }
}
