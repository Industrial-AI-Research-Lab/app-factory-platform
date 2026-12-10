import { createRoot } from 'react-dom/client'
import FilePreview from '../src/components/FilePreview'
import { AuthProvider } from '../src/hooks/useAuth'
import { PreferencesProvider, usePreferences } from '../src/preferences/PreferencesProvider'
import '../src/index.css'

async function waitFor(predicate, message) {
  const deadline = performance.now() + 15000
  let value
  while (!(value = predicate())) {
    if (performance.now() > deadline) throw new Error(message)
    await new Promise(resolve => requestAnimationFrame(resolve))
  }
  return value
}

function Preview({ onClose }) {
  const { setTheme } = usePreferences()
  return <>
    <button id="choose-light" hidden onClick={() => setTheme('light')}>Light</button>
    <button id="choose-dark" hidden onClick={() => setTheme('dark')}>Dark</button>
    <button id="choose-warm" hidden onClick={() => setTheme('warm')}>Warm</button>
    <FilePreview filename="sample.txt" content="Sample" onClose={onClose} />
  </>
}

async function verify() {
  Object.defineProperty(navigator, 'languages', { configurable: true, value: ['en-US'] })
  const root = createRoot(document.getElementById('root'))
  const dialog = () => document.querySelector('[role="dialog"]')
  root.render(<AuthProvider><PreferencesProvider><Preview onClose={() => root.render(null)} /></PreferencesProvider></AuthProvider>)
  const frame = await waitFor(() => dialog()?.querySelector('iframe'), 'The file preview did not open')
  if (frame.getAttribute('aria-busy') !== 'true' || dialog().querySelector('[role="status"]')?.textContent !== 'Loading editor…') {
    throw new Error('The preview did not announce the editor loading state')
  }
  const win = frame.contentWindow
  const editor = await waitFor(() => win.monaco?.editor.getEditors()[0], 'The preview editor did not load')
  await waitFor(() => frame.getAttribute('aria-busy') === 'false' && !dialog().querySelector('[role="status"]'), 'The preview stayed busy after mounting')
  const dialogElement = dialog()
  const surfaces = new Set()
  for (const appearance of ['dark', 'warm', 'light']) {
    document.getElementById(`choose-${appearance}`).click()
    await waitFor(() => document.documentElement.dataset.theme === appearance, `The document did not switch to ${appearance}`)
    if (dialog() !== dialogElement || dialog().querySelector('iframe') !== frame) throw new Error('Changing appearance reopened the file')
    if (win.getComputedStyle(win.document.documentElement).colorScheme !== 'dark') throw new Error('The editor lost its dark color scheme')
    surfaces.add(getComputedStyle(dialogElement).backgroundColor)
  }
  if (surfaces.size !== 3) throw new Error('The preview dialog did not follow all three appearances')
  if (dialogElement.scrollWidth > dialogElement.clientWidth + 1) throw new Error('The preview dialog content overflows its width')
  editor.focus()
  editor.trigger('keyboard', 'actions.find', null)
  const findVisible = () => win.document.querySelector('.find-widget.visible')
  const find = await waitFor(findVisible, 'Find did not open')
  const search = find.querySelector('textarea, input')
  search.focus()
  const result = document.getElementById('result')
  result.textContent = 'Press Escape to dismiss Find'
  await waitFor(() => !findVisible(), 'Escape did not dismiss Find')
  if (!dialog()) throw new Error('Escape closed the preview while Find was open')
  result.textContent = 'Press Escape to close the file preview'
  await waitFor(() => !dialog(), 'Escape inside the editor did not close the preview')
  result.textContent = 'PASS: all three file preview appearances, editor loading and Escape'
}

verify().catch(error => { document.getElementById('result').textContent = `FAIL: ${error.message}` })
