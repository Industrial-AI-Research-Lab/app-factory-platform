import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { API_BASE, apiFetch, getValidAccessToken, readApiError } from '../utils_api.js'
import {
  AUTH_EVENT_NAME,
  AUTH_REQUEST_TIMEOUT_MS,
  AUTH_SESSION_KEY,
  AuthSessionChangedError,
  assertAuthSession,
  clearStoredTokens,
  getAuthSession,
  isAuthStorageKey,
  readAuthAfterWrites,
  removeInactiveSignIn,
  setStoredTokens,
} from '../utils_auth.js'

const AuthContext = createContext(null)

const ROLE_HIERARCHY = { root: 4, tenant_admin: 3, developer: 2, viewer: 1 }

function readAuth() {
  const session = getAuthSession()
  return { session, token: session.accessToken }
}

export function AuthProvider({ children }) {
  const [{ session, token }, setAuth] = useState(readAuth)
  const [profile, setProfile] = useState(null)
  const profileRequest = useRef(null)
  const loginAttempt = useRef(0)

  const syncAuth = useCallback(() => {
    const next = readAuth()
    setAuth(previous => previous.session === next.session && previous.token === next.token ? previous : next)
  }, [])

  const loadProfile = useCallback((profileSession, retry = false) => {
    if (!profileSession.accessToken || getAuthSession() !== profileSession) return null
    const activeRequest = profileRequest.current
    if (activeRequest?.session === profileSession && (!retry || activeRequest.pending)) return activeRequest.result

    setProfile({ session: profileSession, status: 'pending', user: null })
    async function request() {
      try {
        const response = await apiFetch('/auth/me', { signal: AbortSignal.timeout(AUTH_REQUEST_TIMEOUT_MS) }, {
          session: profileSession,
          redirectOnAuthFailure: false,
        })
        if (response.status === 403) {
          await clearStoredTokens('profile-forbidden', profileSession)
          return null
        }
        if (!response.ok) throw new Error(`Profile request failed (${response.status})`)
        const user = await response.json()
        if (!user?.user_id) throw new Error('Profile response missing user ID')
        assertAuthSession(profileSession)
        setProfile({ session: profileSession, status: 'ready', user })
        return user
      } catch {
        if (getAuthSession() === profileSession) {
          setProfile({ session: profileSession, status: 'error', user: null })
        }
        return null
      }
    }

    const entry = { session: profileSession, pending: true }
    entry.result = request().finally(() => { entry.pending = false })
    profileRequest.current = entry
    return entry.result
  }, [])

  useEffect(() => {
    const handleStorage = ({ key, oldValue }) => {
      if (!isAuthStorageKey(key)) return
      readAuthAfterWrites(() => {
        if (key === AUTH_SESSION_KEY) removeInactiveSignIn(oldValue)
        syncAuth()
      })
    }
    window.addEventListener(AUTH_EVENT_NAME, syncAuth)
    window.addEventListener('storage', handleStorage)
    syncAuth()
    return () => {
      window.removeEventListener(AUTH_EVENT_NAME, syncAuth)
      window.removeEventListener('storage', handleStorage)
    }
  }, [syncAuth])

  useEffect(() => {
    if (session.accessToken) {
      loadProfile(session)
    } else {
      profileRequest.current = null
      setProfile(null)
    }
  }, [loadProfile, session])

  const login = useCallback(async (email, password) => {
    const previousSession = getAuthSession()
    if (previousSession.accessToken) {
      syncAuth()
      throw new AuthSessionChangedError()
    }
    const attempt = ++loginAttempt.current
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })

    if (!res.ok) {
      const error = await readApiError(res, `Login failed (${res.status})`)
      if (res.status === 401) error.code ??= 'invalid_credentials'
      if (res.status === 403) error.code ??= 'account_disabled'
      throw error
    }

    const data = await res.json()
    if (typeof data?.access_token !== 'string' || !data.access_token.trim()) {
      throw new Error('Login response missing access token')
    }
    const nextSession = await setStoredTokens(data.access_token, data.refresh_token, 'login', () => {
      assertAuthSession(previousSession)
      if (attempt !== loginAttempt.current) throw new AuthSessionChangedError()
    })
    assertAuthSession(nextSession)
    syncAuth()
    const me = await loadProfile(nextSession)
    const activeSession = getAuthSession()
    if (attempt !== loginAttempt.current || (activeSession !== nextSession && activeSession.accessToken)) {
      throw new AuthSessionChangedError()
    }
    return me
  }, [loadProfile, syncAuth])

  const logout = useCallback(async () => {
    loginAttempt.current += 1
    try {
      if (!await clearStoredTokens('logout')) return false
    } catch (err) {
      if (!(err instanceof AuthSessionChangedError)) throw err
      syncAuth()
      return false
    }
    syncAuth()
    return !getAuthSession().accessToken
  }, [syncAuth])

  const currentProfile = profile?.session === session ? profile : null
  const user = currentProfile?.user || null
  const loading = Boolean(token && (!currentProfile || currentProfile.status === 'pending'))
  const profileError = Boolean(token && currentProfile?.status === 'error')

  const retryProfile = useCallback(() => {
    if (profileError) return loadProfile(session, true)
    return null
  }, [loadProfile, profileError, session])

  const isAuthenticated = useCallback(() => !!token && !!user, [token, user])

  const hasRole = useCallback((requiredRole) => {
    if (!user?.role) return false
    return (ROLE_HIERARCHY[user.role] || 0) >= (ROLE_HIERARCHY[requiredRole] || 0)
  }, [user])

  const value = {
    user,
    token,
    session,
    loading,
    profileError,
    retryProfile,
    login,
    logout,
    isAuthenticated,
    hasRole,
    getAccessToken: getValidAccessToken,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

export default useAuth
