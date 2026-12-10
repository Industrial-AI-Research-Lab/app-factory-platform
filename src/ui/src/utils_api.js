import { AUTH_REQUEST_TIMEOUT_MS, assertAuthSession, clearStoredTokens, getAuthSession, sameAuthTokens, storeRefreshedTokens } from './utils_auth.js'

export { AUTH_EVENT_NAME, clearStoredTokens, getStoredAccessToken, getStoredRefreshToken, setStoredTokens } from './utils_auth.js'

// Centralized API base + auth helpers for dev/prod
const RAW = (import.meta?.env?.VITE_API_BASE || '/api').replace(/\/$/, '')

const TOKEN_REFRESH_SKEW_SECONDS = 30

// Ensure the base ends with '/api' when using a full domain; leave '/api' as-is in dev
function ensureApiSuffix(base) {
  try {
    if (base === '/api') return base
    if (/\/api$/i.test(base)) return base
    if (/^https?:\/\//i.test(base)) return `${base}/api`
    return base
  } catch {
    return base
  }
}

export const API_BASE = ensureApiSuffix(RAW)

function validationIssues(detail) {
  return detail.filter(issue => typeof issue?.msg === 'string' && issue.msg).map(({ msg, type, loc }) => ({
    msg,
    type: typeof type === 'string' ? type : undefined,
    loc: Array.isArray(loc) ? loc.filter(part => typeof part === 'string' || typeof part === 'number') : undefined,
  }))
}

export function formatApiDetail(detail) {
  if (detail == null) return 'Request failed'
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return validationIssues(detail).map(issue => issue.msg).join('; ')
  if (typeof detail === 'object') {
    // Structured rejections ship the actionable part in errors[], not
    // message ("Invalid workflow DAG" vs which node is wrong) — keep both.
    const errs = Array.isArray(detail.errors)
      ? detail.errors.filter(Boolean).map(String).join('; ')
      : ''
    const conflicts = Array.isArray(detail.conflicts)
      ? detail.conflicts
          .map((c) => {
            if (c == null || typeof c !== 'object') return String(c)
            const who = c.name || c.id || ''
            const why = c.reason || ''
            return [who, why].filter(Boolean).join(': ')
          })
          .filter(Boolean)
          .join('; ')
      : ''
    const extras = [errs, conflicts].filter(Boolean).join('; ')
    if (detail.message) return extras ? `${detail.message}: ${extras}` : detail.message
    // Attachment create fail: {error, project_id} — toast the error, not the whole object.
    if (detail.error != null && detail.error !== '') {
      const errText = typeof detail.error === 'string' ? detail.error : formatApiDetail(detail.error)
      return extras ? `${errText}: ${extras}` : errText
    }
    if (extras) return extras
    return JSON.stringify(detail)
  }
  return String(detail)
}

/** Recovery handle from structured create/upload errors (R2: project kept). */
export function projectIdFromApiDetail(detail) {
  if (!detail || typeof detail !== 'object') return null
  const id = detail.project_id
  if (id == null || id === '') return null
  return String(id)
}

const refreshRequests = new WeakMap()

export function apiUrl(path) {
  if (!path) return API_BASE
  if (/^https?:\/\//i.test(path)) return path
  const p = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE}${p}`
}

function withAuth(options, token) {
  const { headers: rawHeaders, ...rest } = options || {}
  const headers = new Headers(rawHeaders || {})

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  return { ...rest, headers }
}

function shouldRefresh(url) {
  return !url.includes('/auth/login') && !url.includes('/auth/refresh')
}

function decodeJwtPayload(token) {
  if (typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length < 2) return null

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    if (typeof atob === 'function') {
      return JSON.parse(atob(base64))
    }

    if (typeof Buffer !== 'undefined') {
      return JSON.parse(Buffer.from(base64, 'base64').toString('utf8'))
    }

    return null
  } catch {
    return null
  }
}

function isTokenExpiringSoon(token, skewSeconds = TOKEN_REFRESH_SKEW_SECONDS) {
  const payload = decodeJwtPayload(token)
  if (!payload?.exp) return false
  return Date.now() >= (Number(payload.exp) - skewSeconds) * 1000
}

async function requestRefresh(session) {
  const previous = { accessToken: session.accessToken, refreshToken: session.refreshToken }
  try {
    const response = await fetch(apiUrl('/auth/refresh'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: previous.refreshToken }),
      signal: AbortSignal.timeout(AUTH_REQUEST_TIMEOUT_MS),
    })

    if (!response.ok) {
      const error = new Error(`Refresh failed (${response.status})`)
      error.status = response.status
      throw error
    }

    const payload = await response.json()
    if (!payload?.access_token) throw new Error('Refresh response missing access token')
    return storeRefreshedTokens(session, payload.access_token, payload.refresh_token || previous.refreshToken, previous)
  } catch (err) {
    assertAuthSession(session)
    if (!sameAuthTokens(previous, session)) return session.accessToken
    throw err
  }
}

export async function refreshAccessToken(session = getAuthSession()) {
  assertAuthSession(session)
  if (refreshRequests.has(session)) return refreshRequests.get(session)

  if (!session.refreshToken) {
    throw new Error('Missing refresh token')
  }

  const request = requestRefresh(session).finally(() => {
    refreshRequests.delete(session)
  })
  refreshRequests.set(session, request)
  return request
}

export async function getValidAccessToken({ throwOnTransientError = false } = {}) {
  const session = getAuthSession()
  const currentToken = session.accessToken
  if (!currentToken) return null

  if (!isTokenExpiringSoon(currentToken)) {
    return currentToken
  }

  try {
    const accessToken = await refreshAccessToken(session)
    assertAuthSession(session)
    return accessToken
  } catch (error) {
    if (getAuthSession() !== session) return null
    const status = error?.status
    if (status >= 400 && status < 500 && status !== 408 && status !== 429) return null
    if (!isTokenExpiringSoon(currentToken, 0)) return currentToken
    if (throwOnTransientError && session.refreshToken) throw error
    return null
  }
}

function redirectToLogin() {
  if (typeof window === 'undefined') return
  if (window.location?.pathname === '/login') return
  window.location.href = '/login'
}

export async function apiFetch(path, options = {}, {
  session = getAuthSession(), redirectOnAuthFailure = true,
} = {}) {
  assertAuthSession(session)
  const url = apiUrl(path)
  const refreshable = shouldRefresh(url)
  const signal = options?.signal
  const endSession = async (reason, tokens) => {
    await clearStoredTokens(reason, session, tokens)
    if (redirectOnAuthFailure && !getAuthSession().accessToken) redirectToLogin()
  }

  if (refreshable && session.refreshToken && isTokenExpiringSoon(session.accessToken)) {
    try {
      await refreshAccessToken(session)
    } catch {
      // The access token can still be valid during the preemptive refresh window.
    }
  }

  assertAuthSession(session)
  signal?.throwIfAborted()
  const sent = { accessToken: session.accessToken, refreshToken: session.refreshToken }
  const response = await fetch(url, withAuth(options, sent.accessToken))
  assertAuthSession(session)

  if (response.status !== 401 || !refreshable) {
    return response
  }

  if (!session.refreshToken && sameAuthTokens(sent, session)) {
    await endSession('missing-refresh-token', sent)
    return response
  }

  signal?.throwIfAborted()
  let attempted = sent
  try {
    if (sameAuthTokens(sent, session)) await refreshAccessToken(session)
    assertAuthSession(session)
    signal?.throwIfAborted()
    attempted = { accessToken: session.accessToken, refreshToken: session.refreshToken }
    const retried = await fetch(url, withAuth(options, attempted.accessToken))
    assertAuthSession(session)
    if (retried.status === 401 && sameAuthTokens(attempted, session)) await endSession('unauthorized-after-refresh', attempted)
    return retried
  } catch (err) {
    assertAuthSession(session)
    if (err.name === 'AbortError' || (signal?.aborted && err === signal.reason)) throw err
    if (!redirectOnAuthFailure && err.status !== 401 && err.status !== 403) throw err
    if (sameAuthTokens(attempted, session)) await endSession('refresh-failed', attempted)
    return response
  }
}

export function createApiError(status, body, fallbackMessage = `Server error (${status})`) {
  const detail = Array.isArray(body?.detail) ? validationIssues(body.detail) : body?.detail
  const message = body == null ? fallbackMessage : formatApiDetail(detail) || fallbackMessage
  const code = detail?.code ?? body?.code
  const params = detail?.params ?? body?.params
  return Object.assign(new Error(message), { status, code, params, detail })
}

export async function readApiError(response, fallbackMessage) {
  const body = await response.json().catch(() => null)
  return createApiError(response.status, body, fallbackMessage)
}

export async function apiJson(path, options) {
  const res = await apiFetch(path, options)
  if (!res.ok) throw await readApiError(res)
  return res.json()
}

/**
 * Mint a short-TTL download URL via API (JSON {url}).
 * Paths must be without /api prefix (apiUrl adds VITE_API_BASE), e.g.
 * `/projects/{id}/attachments/{aid}` — same pattern as archive download-url.
 */
export async function presignedDownloadUrl(path) {
  if (!path) throw new Error('Missing download path')
  const data = await apiJson(path)
  const url = data?.url
  if (!url || typeof url !== 'string') {
    throw new Error('Download URL missing from API response')
  }
  return url
}

// The link is a signed storage address, or a path on this API that carries its own token.
export async function openPresignedDownload(path) {
  window.open(apiUrl(await presignedDownloadUrl(path)), '_blank', 'noopener,noreferrer')
}
