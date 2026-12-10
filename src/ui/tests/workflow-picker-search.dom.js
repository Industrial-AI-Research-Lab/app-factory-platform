export function assert(condition, message) {
  if (!condition) throw new Error(message)
}

export async function waitFor(predicate, message) {
  const deadline = performance.now() + 6000
  while (!predicate()) {
    if (performance.now() > deadline) throw new Error(message)
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

export const settle = () => new Promise(resolve => setTimeout(resolve, 30))
export const $ = (selector, scope = document) => scope.querySelector(selector)
export const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)]
export const trigger = () => $('button[aria-haspopup="listbox"]')
export const search = () => $('input[role="combobox"]')
export const counter = () => search().parentElement.querySelector('.tabular-nums').textContent
const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set

export function press(key, target = document.activeElement) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
}

export async function type(input, value) {
  setValue.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await settle()
}

export async function openList() {
  trigger().click()
  await waitFor(() => search() && document.activeElement === search(), 'K1: the search field did not take focus on open')
}
