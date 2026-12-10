import { createRoot } from 'react-dom/client'
import '../src/index.css'
import { AuthProvider, useAuth } from '../src/hooks/useAuth.jsx'
import { PreferencesProvider, usePreferences } from '../src/preferences/PreferencesProvider.jsx'
import { setStoredTokens } from '../src/utils_auth.js'

const params = new URLSearchParams(window.location.search)
const deviceOnly = params.has('deviceOnly')
const checkSystem = params.has('system')
const systemTheme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
const chosenTheme = systemTheme === 'light' ? 'dark' : 'light'

function Choices() {
  const { user } = useAuth()
  const { setTheme, setLocale } = usePreferences()
  if (deviceOnly && !user) return null
  if (checkSystem) return <>
    <button onClick={() => setTheme('light')}>Light</button>
    <button onClick={() => setTheme('dark')}>Dark</button>
    <button onClick={() => setTheme('warm')}>Warm</button>
    <button onClick={() => setTheme('system')}>System</button>
  </>
  return <>
    <button onClick={() => setTheme(chosenTheme)}>Choose appearance</button>
    <button onClick={() => setLocale('ru')}>Choose language</button>
  </>
}

async function waitFor(predicate, detail) {
  const deadline = performance.now() + 6000
  while (!predicate()) {
    if (performance.now() > deadline) throw new Error(detail)
    await new Promise(resolve => requestAnimationFrame(resolve))
  }
}

async function openTab({ stale = false } = {}) {
  const frame = document.createElement('iframe')
  const url = new URL(window.location.href)
  url.searchParams.set('tab', stale ? 'stale' : 'live')
  frame.src = url.href
  document.body.append(frame)
  await waitFor(() => frame.contentDocument?.querySelector('button'), 'The preference controls did not load')
  return frame.contentDocument
}

async function verify() {
  const key = 'appfactory:guest-preferences'
  localStorage.removeItem(`${key}:locale`)
  localStorage.removeItem(`${key}:theme`)
  localStorage.setItem(key, JSON.stringify({ locale: 'en', theme: systemTheme }))
  if (deviceOnly) await setStoredTokens('device-preferences-fixture', 'device-preferences-refresh')

  const [appearanceTab, languageTab] = await Promise.all([openTab(), openTab({ stale: true })])
  appearanceTab.querySelectorAll('button')[0].click()
  await waitFor(() => appearanceTab.documentElement.dataset.theme === chosenTheme, 'The appearance did not change')
  if (languageTab.documentElement.dataset.theme !== systemTheme) throw new Error('The language tab did not keep its stale appearance')
  languageTab.querySelectorAll('button')[1].click()

  await waitFor(() => appearanceTab.documentElement.lang === 'ru', 'The other tab did not receive the language')
  const freshTab = await openTab()
  if (freshTab.documentElement.lang !== 'ru') throw new Error('The language was lost on reload')
  if (freshTab.documentElement.dataset.theme !== chosenTheme) throw new Error('The language choice overwrote the other tab’s appearance')
}

async function verifySystem() {
  localStorage.setItem('appfactory:guest-preferences:theme', 'system')
  const frame = document.createElement('iframe')
  frame.style.colorScheme = 'light'
  const url = new URL(window.location.href)
  url.searchParams.set('tab', 'live')
  frame.src = url.href
  document.body.append(frame)
  const root = () => frame.contentDocument.documentElement
  const choice = label => [...frame.contentDocument.querySelectorAll('button')].find(button => button.textContent === label)
  const theme = (expected, scheme = expected) => waitFor(() =>
    root().dataset.theme === expected
      && frame.contentWindow.getComputedStyle(root()).colorScheme === scheme
      && frame.contentDocument.querySelector('meta[name="color-scheme"]').content === scheme,
  `The ${expected} palette did not reach the document with the ${scheme} native scheme`)
  const device = async expected => {
    frame.style.colorScheme = expected
    await waitFor(() => frame.contentWindow.matchMedia('(prefers-color-scheme: dark)').matches === (expected === 'dark'),
      `The browser did not report the ${expected} device scheme`)
  }

  await waitFor(() => choice('Warm'), 'The appearance controls did not load')
  await theme('light')
  await device('dark')
  await theme('dark')
  choice('Light').click()
  await theme('light')
  await device('light')
  await device('dark')
  await theme('light')
  choice('Dark').click()
  await theme('dark')
  await device('light')
  await theme('dark')
  choice('Warm').click()
  await theme('warm', 'light')
  await device('dark')
  await theme('warm', 'light')
  await device('light')
  await theme('warm', 'light')
  choice('System').click()
  await theme('light')
  await device('dark')
  await theme('dark')
}

if (params.has('tab')) {
  // Keep the second tab stale when it saves after the first tab.
  if (params.get('tab') === 'stale') window.addEventListener('storage', event => event.stopImmediatePropagation())
  window.fetch = async (input, options) => {
    if (!String(input).endsWith('/api/auth/me') || (options?.method && options.method !== 'GET')) {
      throw new Error(`Unexpected request ${input}`)
    }
    return Response.json({
      user_id: 'device-preferences-user',
      preferences: { locale: 'en', theme: systemTheme, version: 1 },
      preferences_write_enabled: false,
    })
  }
  createRoot(document.getElementById('root')).render(<AuthProvider><PreferencesProvider><Choices /></PreferencesProvider></AuthProvider>)
} else {
  const result = document.getElementById('result')
  const run = checkSystem ? verifySystem : verify
  run().then(() => {
    result.textContent = checkSystem
      ? 'PASS: system appearance follows the browser and all three manual palettes take precedence'
      : 'PASS: independent device preferences survive a stale tab’s write'
  }).catch(error => {
    result.textContent = `FAIL: ${error.message}`
  })
}
