import { createRoot } from 'react-dom/client'
import Harness from './dialog-sheet.harness'
import '../src/index.css'
import { contrastRatio } from '../src/theme/contrast'

const params = new URLSearchParams(location.search)
const requestedTheme = params.get('theme')
const theme = ['dark', 'warm'].includes(requestedTheme) ? requestedTheme : 'light'
document.documentElement.dataset.theme = theme
const result = document.getElementById('result')
const calls = { confirm: 0, close: 0, submitted: [] }
const warnings = []
for (const level of ['warn', 'error']) {
  const original = console[level]
  console[level] = (...args) => {
    warnings.push(args.map(String).join(' '))
    original.apply(console, args)
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function waitFor(check, message, timeout = 3000) {
  const start = performance.now()
  while (performance.now() - start < timeout) {
    const value = check()
    if (value) return value
    await sleep(20)
  }
  throw new Error(message)
}
function assert(condition, message) {
  if (!condition) throw new Error(message)
}
const dialog = () => document.querySelector('[role="dialog"]')
const labelOf = (element, attribute) => document.getElementById(element.getAttribute(attribute))?.textContent
const press = (key, options = {}) =>
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }))
const byText = (scope, text) => [...scope.querySelectorAll('button')].find((button) => button.textContent === text)
const near = (a, b) => Math.abs(a - b) <= 1
const channels = name => getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim().replace(/\s+/g, ', ')
const color = name => `rgb(${channels(name)})`
const hex = rgb => '#' + rgb.match(/\d+/g).slice(0, 3).map(channel => Number(channel).toString(16).padStart(2, '0')).join('')
const contrast = (foreground, background) => contrastRatio(hex(foreground), hex(background))

async function open(triggerId, name) {
  const trigger = document.getElementById(triggerId)
  trigger.focus()
  trigger.click()
  const element = await waitFor(() => dialog(), name + ' did not open')
  assert(labelOf(element, 'aria-labelledby') === name, name + ' is not named by its title')
  assert(element.getAttribute('aria-modal') === 'true', name + ' is not marked modal')
  return { trigger, element }
}

async function closedWithFocusOn(trigger, name) {
  await waitFor(() => !dialog(), name + ' did not close')
  await waitFor(() => document.activeElement === trigger, name + ' did not return focus to the button that opened it')
}

async function verify() {
  await waitFor(() => document.getElementById('shared-checkbox'), 'The harness did not render')
  const outlineButton = getComputedStyle(document.getElementById('open-confirm'))
  assert(outlineButton.backgroundColor === color('paper') && outlineButton.color === color('danger'), 'The destructive opener did not use danger text on Paper')
  const ghost = getComputedStyle(document.getElementById('outside'))
  assert(ghost.backgroundColor === 'rgba(0, 0, 0, 0)' && ghost.borderWidth === '0px' && ghost.color === color('ink'), 'The ghost button did not use unfilled Ink styling')
  for (const id of ['plain-checkbox', 'shared-checkbox']) {
    const box = document.getElementById(id)
    assert(getComputedStyle(box).accentColor === color('ink'), id + ' is not Ink when on: ' + getComputedStyle(box).accentColor)
  }
  const shared = document.getElementById('shared-checkbox')
  document.querySelector('label[for="shared-checkbox"]').click()
  assert(!shared.checked, 'Clicking the checkbox label did not toggle it')
  assert(labelOf(shared, 'aria-describedby') === 'Disabled users cannot sign in.', 'The checkbox is not described by its description')

  let { trigger, element } = await open('open-confirm', 'Delete user?')
  assert(labelOf(element, 'aria-describedby') === 'They lose access at once.', 'The dialog is not described by its message')
  const cancel = byText(element, 'Cancel')
  const confirm = byText(element, 'Delete')
  const secondary = getComputedStyle(cancel)
  assert(secondary.backgroundColor === color('paper') && secondary.color === color('ink'), 'The secondary button did not use Ink on Paper')
  assert(contrast(secondary.borderColor, secondary.backgroundColor) >= 3, 'The secondary button boundary lacks contrast')
  await waitFor(() => document.activeElement === cancel, 'Focus did not move to Cancel when the dialog opened')
  assert(document.getElementById('root').getAttribute('aria-hidden') === 'true', 'The page behind the dialog is not hidden from screen readers')
  const overlay = [...document.body.children].find((node) => node !== element && node.dataset.state === 'open')
  assert(overlay && getComputedStyle(overlay).backgroundColor === `rgba(${channels('scrim')}, 0.2)`, 'The dialog backdrop did not use the scrim role at 20%')
  const box = element.getBoundingClientRect()
  assert(box.width <= 448 && near(box.left + box.width / 2, innerWidth / 2), 'The dialog is not a centred 448px card')
  assert(getComputedStyle(element).boxShadow.includes('0px 25px 50px -12px'), 'The dialog does not cast the Sheet shadow')
  assert(getComputedStyle(confirm).backgroundColor === color('danger-fill'), 'The destructive confirm is not filled Danger')
  assert(contrast(getComputedStyle(confirm).color, getComputedStyle(confirm).backgroundColor) >= 4.5, 'The destructive confirm label lacks contrast')

  confirm.focus()
  press('Tab')
  assert(document.activeElement === cancel, 'Tab from the last button left the dialog')
  press('Tab', { shiftKey: true })
  assert(document.activeElement === confirm, 'Shift+Tab from the first button left the dialog')
  document.getElementById('outside').focus()
  assert(element.contains(document.activeElement), 'Focus escaped the dialog to the page behind')

  press('Escape')
  await closedWithFocusOn(trigger, 'Escape')
  assert(calls.close === 1 && calls.confirm === 0, 'Escape did not close the dialog through onClose')

  ;({ trigger, element } = await open('open-confirm', 'Delete user?'))
  const backdrop = [...document.body.children].find((node) => node !== element && node.dataset.state === 'open')
  backdrop.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse' }))
  await closedWithFocusOn(trigger, 'A click outside')
  assert(calls.close === 2, 'A click outside did not close the dialog through onClose')

  ;({ element } = await open('open-confirm', 'Delete user?'))
  byText(element, 'Delete').click()
  await waitFor(() => !dialog(), 'Delete did not close the dialog')
  assert(calls.confirm === 1 && calls.close === 2, 'Delete did not confirm exactly once')

  const menuButton = document.getElementById('open-menu')
  menuButton.focus()
  menuButton.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse' }))
  const menuItem = await waitFor(
    () => [...document.querySelectorAll('[role="menuitem"]')].find((node) => node.textContent === 'Stop the run'),
    'The menu did not open',
  )
  menuItem.click()
  const fromMenu = await waitFor(() => dialog(), 'Choosing a menu item did not open the dialog')
  await waitFor(() => fromMenu.contains(document.activeElement), 'Focus did not move into the dialog opened from the menu')
  await waitFor(() => !document.querySelector('[role="menu"]'), 'The menu stayed open after its item opened the dialog')
  // Radix hears Escape in the dialog about 10ms after the menu unmounts, long before a person could press it.
  await sleep(50)
  press('Escape')
  await closedWithFocusOn(menuButton, 'The dialog opened from the menu')
  await waitFor(() => getComputedStyle(document.body).pointerEvents !== 'none', 'The page stayed unclickable after the dialog from the menu closed')

  ;({ trigger, element } = await open('open-sheet', 'New user'))
  const email = element.querySelector('input[name="email"]')
  await waitFor(() => document.activeElement === email, 'Focus did not move to the first field when the sheet opened')
  const surface = getComputedStyle(element).backgroundColor
  assert(contrast(getComputedStyle(email).borderColor, surface) >= 3, 'The field boundary lacks contrast')
  assert(getComputedStyle(email).outlineStyle === 'solid' && parseInt(getComputedStyle(email).outlineWidth, 10) >= 2, 'The focused field lacks a visible outline')
  assert(contrast(getComputedStyle(email).outlineColor, surface) >= 3, 'The focus outline lacks contrast')
  assert(contrast(getComputedStyle(email, '::placeholder').color, getComputedStyle(email).backgroundColor) >= 4.5, 'The placeholder lacks contrast')
  for (const control of element.querySelectorAll('[aria-invalid="true"]')) {
    const { backgroundColor, borderColor, color: foreground } = getComputedStyle(control)
    assert(backgroundColor === color('paper') && foreground === color('ink'), `${control.tagName} did not use Ink on Paper`)
    assert(borderColor === color('danger') && contrast(borderColor, surface) >= 3, `${control.tagName} invalid boundary lacks contrast`)
    const error = document.getElementById(control.getAttribute('aria-describedby'))
    assert(contrast(getComputedStyle(error).color, surface) >= 4.5, `${control.tagName} invalid message lacks contrast`)
  }
  const disabled = element.querySelector('input:disabled')
  assert(contrast(getComputedStyle(disabled).color, getComputedStyle(disabled).backgroundColor) >= 4.5, 'The disabled field value lacks contrast')
  const sheet = element.getBoundingClientRect()
  assert(near(sheet.width, Math.min(672, innerWidth)), 'The sheet is not 672px wide: ' + sheet.width)
  assert(near(sheet.right, innerWidth) && near(sheet.top, 0) && near(sheet.height, innerHeight), 'The sheet does not fill the right side')
  assert(getComputedStyle(element).boxShadow.includes('0px 25px 50px -12px'), 'The sheet does not cast the Sheet shadow')
  const path = location.pathname + location.search
  email.value = 'anna@example.com'
  byText(element, 'Create').click()
  await waitFor(() => !dialog(), 'Create did not close the sheet')
  assert(calls.submitted.length === 1 && calls.submitted[0] === 'anna@example.com', 'Create did not submit the form once')
  assert(location.pathname + location.search === path, 'Submitting the sheet navigated the page')

  ;({ trigger, element } = await open('open-sheet', 'New user'))
  element.querySelector('button[aria-label="Close"]').click()
  await closedWithFocusOn(trigger, 'The Close button')

  const radixWarnings = warnings.filter((text) => /Dialog|aria-describedby|DialogTitle/i.test(text))
  assert(radixWarnings.length === 0, 'Accessibility warnings: ' + radixWarnings.join(' | '))

  result.dataset.status = 'passed'
  result.textContent = 'PASS: checkbox colour and label, dialog and sheet focus, Escape, click outside, confirm, submit and close'
}

createRoot(document.getElementById('root')).render(<Harness calls={calls} />)
const show = params.get('show')
if (show) {
  waitFor(() => document.getElementById('open-' + show), 'Unknown ?show= value: ' + show).then((trigger) => trigger.click())
} else {
  verify().catch((error) => {
    result.dataset.status = 'failed'
    result.textContent = 'FAIL: ' + error.message
  })
}
