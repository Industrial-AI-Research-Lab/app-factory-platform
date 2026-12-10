export const AUTH_EVENT_NAME = 'AppFactory:auth-updated'
export const AUTH_REQUEST_TIMEOUT_MS = 15000
export const AUTH_SESSION_KEY = 'appfactory:auth-session'

const LEGACY_TOKEN_KEYS = ['access_token', 'token', 'refresh_token']
const signedInKey = id => `${AUTH_SESSION_KEY}:${id}:active`
const tokensKey = id => `${AUTH_SESSION_KEY}:${id ?? 'legacy'}:tokens`

export class AuthSessionChangedError extends Error {
  constructor() {
    super('Authentication session changed')
    this.name = 'AuthSessionChangedError'
  }
}

let currentSession

function getStorage() {
  try {
    return globalThis.localStorage
  } catch {
    return null
  }
}

function withAuthLock(mode, callback) {
  const locks = globalThis.navigator?.locks
  return locks?.request ? locks.request(AUTH_SESSION_KEY, { mode }, () => callback(true)) : callback(false)
}

export function readAuthAfterWrites(read) {
  return withAuthLock('shared', read)
}

function readTokens(storage, key) {
  try {
    const tokens = JSON.parse(storage?.getItem(key) ?? 'null')
    return typeof tokens?.accessToken === 'string' && tokens.accessToken ? tokens : null
  } catch {
    return null
  }
}

function readLegacyTokens(storage) {
  const accessToken = storage?.getItem('access_token') || storage?.getItem('token')
  if (!accessToken) return null
  return { accessToken, refreshToken: storage.getItem('refresh_token') }
}

export function sameAuthTokens(left, right) {
  return left?.accessToken === right?.accessToken && left?.refreshToken === right?.refreshToken
}

export function isAuthStorageKey(key) {
  return key === null || (typeof key === 'string' && (
    key === AUTH_SESSION_KEY || key.startsWith(`${AUTH_SESSION_KEY}:`) || LEGACY_TOKEN_KEYS.includes(key)
  ))
}

export function getAuthSession() {
  const storage = getStorage()
  const activeId = storage?.getItem(AUTH_SESSION_KEY) ?? null
  const shared = readLegacyTokens(storage)
  const alias = storage?.getItem('token') ?? null
  const active = activeId && storage.getItem(signedInKey(activeId)) ? readTokens(storage, tokensKey(activeId)) : null
  const noLegacyTokens = !shared && (storage?.getItem('refresh_token') ?? null) === null
  const marked = alias === '' && active?.legacy === null && noLegacyTokens
  const mirrored = alias === null && shared && sameAuthTokens(active?.legacy, shared)
  const id = marked || mirrored ? activeId : null
  // A nonempty legacy alias can hide a logout the new tab never saw.
  if (active && Object.hasOwn(active, 'legacy') && (alias || (alias === null && noLegacyTokens))) {
    removeSignIn(storage, activeId)
  }
  const legacy = id ? active.legacy : activeId ? null : shared
  const stored = id ? active : readTokens(storage, tokensKey(null))
  const tokens = id || (legacy && sameAuthTokens(stored?.legacy, legacy)) ? stored : legacy
  // A sign-in can start and end between reads, leaving only its stored ID.
  if (currentSession?.activeId !== activeId || currentSession?.id !== id || !sameAuthTokens(currentSession?.legacy, legacy)) {
    currentSession = { activeId, id, legacy }
  }
  return Object.assign(currentSession, {
    accessToken: tokens?.accessToken || null,
    refreshToken: typeof tokens?.refreshToken === 'string' ? tokens.refreshToken : null,
  })
}

export function getStoredAccessToken() {
  return getAuthSession().accessToken
}

export function getStoredRefreshToken() {
  return getAuthSession().refreshToken
}

export function assertAuthSession(session) {
  if (getAuthSession() !== session) throw new AuthSessionChangedError()
}

function removeSignIn(storage, id) {
  if (id) storage.removeItem(signedInKey(id))
  storage.removeItem(tokensKey(id))
}

function setLogoutMarker(storage, previousId) {
  if (previousId && storage.getItem('token') !== '' && readTokens(storage, tokensKey(previousId))?.legacy === null) {
    removeSignIn(storage, previousId)
  }
  storage.setItem('token', '')
}

export function removeInactiveSignIn(id) {
  const storage = getStorage()
  if (storage && storage.getItem(AUTH_SESSION_KEY) !== (id ?? null)) removeSignIn(storage, id)
}

function notifyAuthChanged(reason) {
  const { accessToken, refreshToken } = getAuthSession()
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(AUTH_EVENT_NAME, {
      detail: {
        access_token: accessToken,
        refresh_token: refreshToken,
        reason,
      },
    }))
  }
}

export function setStoredTokens(accessToken, refreshToken, reason = 'updated', beforePublish) {
  if (!accessToken) return clearStoredTokens(reason)
  return withAuthLock('exclusive', mirror => {
    beforePublish?.()
    const storage = getStorage()
    if (!storage) return
    // Consecutive logins can return identical tokens, so each login needs its own ID.
    const id = crypto.getRandomValues(new Uint32Array(4)).join('-')
    const pair = { accessToken, refreshToken: typeof refreshToken === 'string' && refreshToken ? refreshToken : null }
    try {
      storage.setItem(tokensKey(id), JSON.stringify({ ...pair, legacy: mirror ? pair : null }))
      storage.setItem(signedInKey(id), '1')
      const previousId = storage.getItem(AUTH_SESSION_KEY)
      storage.removeItem('refresh_token')
      if (mirror) {
        storage.removeItem('token')
        storage.setItem('access_token', accessToken)
        if (pair.refreshToken) storage.setItem('refresh_token', pair.refreshToken)
      } else {
        // Without a lock, tabs can mix credentials from different sign-ins.
        // Older versions treat the empty `token` as signed out and remove it on sign-out.
        setLogoutMarker(storage, previousId)
        storage.removeItem('access_token')
      }
      storage.setItem(AUTH_SESSION_KEY, id)
      removeInactiveSignIn(previousId)
    } finally {
      removeInactiveSignIn(id)
    }
    const session = getAuthSession()
    if (session.id !== id) throw new AuthSessionChangedError()
    notifyAuthChanged(reason)
    return session
  })
}

export function clearStoredTokens(reason = 'cleared', session, expectedTokens) {
  const requestedSession = session === undefined ? getAuthSession() : session
  const storage = getStorage()
  const activeId = storage?.getItem(AUTH_SESSION_KEY) ?? null
  const clearRetired = session === undefined && activeId && !storage.getItem(signedInKey(activeId))
  const legacyValues = LEGACY_TOKEN_KEYS.map(key => storage?.getItem(key))
  return withAuthLock('exclusive', mirror => {
    if (!storage) return false
    assertAuthSession(requestedSession)
    if (storage.getItem(AUTH_SESSION_KEY) !== activeId) return false
    if (expectedTokens && !sameAuthTokens(expectedTokens, requestedSession)) return false
    removeSignIn(storage, requestedSession.id)
    const canClearLegacy = !activeId || requestedSession.id || clearRetired
    if (canClearLegacy && LEGACY_TOKEN_KEYS.every((key, index) => storage.getItem(key) === legacyValues[index])) {
      for (const key of LEGACY_TOKEN_KEYS) {
        if (storage.getItem(AUTH_SESSION_KEY) !== activeId) break
        if (key === 'token' && !mirror) setLogoutMarker(storage, activeId)
        else storage.removeItem(key)
      }
    }
    notifyAuthChanged(reason)
    return true
  })
}

export function storeRefreshedTokens(session, accessToken, refreshToken, previous = session) {
  assertAuthSession(session)
  if (!sameAuthTokens(previous, session)) return session.accessToken
  const storage = getStorage()
  if (!storage) return accessToken
  // A refresh can publish only to its own sign-in. Logout removes the sign-in marker,
  // so a late refresh cannot make that sign-in active again.
  const key = tokensKey(session.id)
  const value = JSON.stringify({ accessToken, refreshToken, legacy: session.legacy })
  storage.setItem(key, value)
  if (getAuthSession() !== session) {
    if (storage.getItem(key) === value) storage.removeItem(key)
    throw new AuthSessionChangedError()
  }
  notifyAuthChanged('refreshed')
  return session.accessToken
}
