import { createRoot } from 'react-dom/client'
import App from '../src/App.jsx'
import '../src/index.css'
import { AUTH_SESSION_KEY, getAuthSession } from '../src/utils_auth.js'

const profile = {
  user_id: 'sign-in-user', name: 'Fixture user', email: 'fixture@example.test', role: 'developer', tenant_id: 'test',
  preferences: { locale: 'en', theme: 'light', version: 0 }, preferences_write_enabled: true,
}
const params = new URLSearchParams(window.location.search)
const app = params.get('app')
const draftPath = '/?keep=location#composer'

function mountApp() {
  window.fetch = (input, options) => window.parent.signInBackend(app, input, options)
  const state = app.startsWith('reset-') ? { usr: { passwordReset: true } } : null
  window.history.replaceState(state, '', app === 'draft' ? draftPath : '/login')
  document.getElementById('result').hidden = true
  createRoot(document.getElementById('root')).render(<App />)
}

function openApp(name) {
  const frame = document.createElement('iframe')
  frame.title = name
  frame.width = '100%'
  frame.height = '380'
  frame.src = `/tests/sign-in-session.html?app=${name}`
  document.body.append(frame)
  return frame
}

function type(input, value) {
  const prototype = Object.getPrototypeOf(input)
  Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function assert(condition, detail) {
  if (!condition) throw new Error(detail)
}

async function waitFor(predicate, detail) {
  const deadline = performance.now() + 6000
  let value
  while (!(value = predicate())) {
    if (performance.now() > deadline) throw new Error(detail)
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
  return value
}

async function signIn(frame, beforeSubmit) {
  const form = await waitFor(() => frame.contentDocument.querySelector('form #email')?.form, 'The sign-in form did not open')
  type(form.querySelector('#email'), profile.email)
  type(form.querySelector('#password'), 'fixture-password')
  await waitFor(() => !form.querySelector('button[type=submit]').disabled, 'The sign-in button stayed disabled')
  beforeSubmit?.()
  form.requestSubmit()
}

function installBackend({ login, loadProfile = () => Response.json(profile) }) {
  window.signInBackend = async (frame, input) => {
    const { pathname } = new URL(typeof input === 'string' ? input : input.url, window.location.origin)
    if (pathname === '/api/auth/login') return login(frame)
    if (pathname === '/api/auth/me') return loadProfile(frame)
    return Response.json([])
  }
}

async function checkDraftSurvivesLoginVisit() {
  let logins = 0
  let requestedProfile = false
  const profileResponse = Promise.withResolvers()
  installBackend({
    login() {
      logins += 1
      return Response.json({ access_token: `fixture-${logins}`, refresh_token: `refresh-${logins}` })
    },
    async loadProfile(frame) {
      if (frame === 'revisit') {
        requestedProfile = true
        await profileResponse.promise
      }
      return Response.json(profile)
    },
  })

  const draftFrame = openApp('draft')
  await signIn(draftFrame)
  const prompt = await waitFor(() => draftFrame.contentDocument.querySelector('textarea'), 'The project composer did not open')
  assert(draftFrame.contentWindow.location.href.endsWith(draftPath), 'Sign-in lost the requested URL')
  const draft = 'Keep this unsent project request'
  type(prompt, draft)

  const revisit = openApp('revisit')
  await waitFor(() => requestedProfile, 'The new page did not verify the stored session')
  assert(!revisit.contentDocument.querySelector('#password'), 'The login page offered credentials while another tab was signed in')
  assert(!revisit.contentDocument.querySelector('textarea'), 'The new page rendered the workspace before verifying the profile')
  profileResponse.resolve()
  await waitFor(() => revisit.contentWindow.location.pathname === '/', 'The verified session did not open the workspace')
  assert(logins === 1, 'Visiting /login replaced an existing sign-in')
  assert(draftFrame.contentDocument.querySelector('textarea') === prompt && prompt.value === draft, 'The first tab lost its draft')
}

async function checkStaleFormDoesNotStartLogin() {
  let logins = 0
  installBackend({
    login() {
      logins += 1
      return Response.json({ access_token: 'late-sign-in', refresh_token: 'late-refresh' })
    },
  })

  const staleForm = openApp('stale-form')
  await signIn(staleForm, () => localStorage.setItem('access_token', 'active-from-another-tab'))
  await waitFor(() => staleForm.contentWindow.location.pathname === '/', 'The active session was not adopted')
  assert(logins === 0, 'Submitting a stale login form sent new credentials while a session was already active')
  assert(localStorage.getItem('access_token') === 'active-from-another-tab', 'The stale form replaced the active account')
}

async function checkCompetingSignIns(malformed) {
  let bodyRequested = false
  const delayedBody = Promise.withResolvers()
  installBackend({
    login(frame) {
      if (frame === 'slow-sign-in') {
        const response = new Response()
        response.json = () => {
          bodyRequested = true
          return delayedBody.promise
        }
        return response
      }
      return Response.json({ access_token: 'first-valid-session', refresh_token: 'first-refresh' })
    },
  })

  await signIn(openApp('slow-sign-in'))
  await waitFor(() => bodyRequested, 'The first tab did not submit its login')
  const firstToFinish = openApp('first-to-finish')
  await signIn(firstToFinish)
  await waitFor(() => firstToFinish.contentDocument.querySelector('textarea'), 'The first completed sign-in did not open the workspace')

  delayedBody.resolve(malformed ? {} : { access_token: 'late-session', refresh_token: 'late-refresh' })
  await Promise.resolve()
  await navigator.locks.request(AUTH_SESSION_KEY, { mode: 'shared' }, () => {
    assert(getAuthSession().accessToken === 'first-valid-session', 'A delayed login response removed or replaced the active session')
  })
}

const button = (frame, label) => [...frame.contentDocument.querySelectorAll('button')]
  .find((element) => element.textContent.trim() === label)

async function checkPasswordResetReceipt() {
  let logins = 0
  installBackend({
    login() {
      logins += 1
      return Response.json({ access_token: 'after-reset', refresh_token: 'reset-refresh' })
    },
  })
  localStorage.setItem('access_token', 'before-reset')

  const receipt = openApp('reset-receipt')
  const signOut = await waitFor(() => button(receipt, 'Sign out'), 'The reset receipt did not let the signed-in user sign out')
  const resetStatus = () => [...receipt.contentDocument.querySelectorAll('[role=status]')]
    .some((element) => element.textContent.includes('Password reset.'))
  assert(resetStatus(), 'The signed-in user did not see password reset confirmation')
  assert(!receipt.contentDocument.querySelector('#password'), 'The reset receipt accepted new credentials before sign-out')
  const continueLink = [...receipt.contentDocument.querySelectorAll('a')].find((link) => link.textContent === 'Continue')
  assert(continueLink?.getAttribute('href') === '/', 'The reset receipt did not offer a way back to the workspace')

  signOut.click()
  await waitFor(() => receipt.contentDocument.querySelector('#password'), 'Signing out from the reset receipt did not open sign-in')
  assert(resetStatus(), 'Signing out removed the password reset confirmation')
  assert(!getAuthSession().accessToken, 'The previous account remained signed in')
  await signIn(receipt)
  await waitFor(() => receipt.contentWindow.location.pathname === '/', 'Signing in after password reset did not open the workspace')
  assert(logins === 1 && getAuthSession().accessToken === 'after-reset', 'Signing in after password reset did not open a new session')
}

async function checkProfileRecovery() {
  let requests = 0
  installBackend({
    login() { throw new Error('Profile recovery must not send credentials') },
    loadProfile(frame) {
      if (frame === 'invalid') return new Response(null, { status: 403 })
      return ++requests === 1 ? new Response(null, { status: 503 }) : Response.json(profile)
    },
  })
  localStorage.setItem('access_token', 'saved-session')

  const recovery = openApp('recover')
  const retry = await waitFor(() => button(recovery, 'Try again'), 'The profile failure did not offer a retry')
  assert(button(recovery, 'Sign out'), 'The profile failure did not offer sign-out')
  assert(!recovery.contentDocument.querySelector('#password'), 'A temporary failure exposed a new login form')
  assert(!recovery.contentDocument.querySelector('textarea'), 'A temporary failure exposed the workspace')
  retry.click()
  await waitFor(() => recovery.contentWindow.location.pathname === '/', 'Retry did not recover the signed-in session')
  assert(requests === 2, 'Profile recovery made an extra request')
  recovery.remove()

  const invalid = openApp('invalid')
  await waitFor(() => invalid.contentDocument.querySelector('#password'), 'An invalid profile did not return to sign-in')
  assert(!getAuthSession().accessToken, 'The rejected account remained signed in')
}

if (app) {
  mountApp()
} else {
  const checks = {
    revisit: checkDraftSurvivesLoginVisit,
    stale: checkStaleFormDoesNotStartLogin,
    late: () => checkCompetingSignIns(false),
    malformed: () => checkCompetingSignIns(true),
    reset: checkPasswordResetReceipt,
    recovery: checkProfileRecovery,
  }
  const check = checks[params.get('case') || 'revisit']
  check().then(() => {
    document.getElementById('result').textContent = 'PASS: opening sign-in preserves the active session'
  }).catch((error) => {
    document.getElementById('result').textContent = `FAIL: ${error.message}`
  })
}
