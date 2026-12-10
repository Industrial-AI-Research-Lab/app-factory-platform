// Simple global notify utility using a CustomEvent so any component can trigger toasts
// Usage: import { notify } from './utils_notify';
// notify({ title: 'Invalid API key', message: 'Open Settings to update.', variant: 'error', action: { label: 'Open Settings', href: '/settings' } })

export function notify(detail) {
  try {
    const evt = new CustomEvent('app-notify', { detail })
    window.dispatchEvent(evt)
  } catch (e) {
    // no-op
  }
}

// One action can report the same outcome twice, from its own reply and from the event
// every open tab receives; a shared key keeps that to one toast.
export function addNotice(items, notice) {
  return notice.key && items.some((item) => item.key === notice.key) ? items : [...items, notice]
}

export function notifyClear() {
  try {
    const evt = new CustomEvent('app-notify-clear')
    window.dispatchEvent(evt)
  } catch (e) {
    // no-op
  }
}
