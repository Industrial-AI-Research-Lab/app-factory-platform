/** Not part of workflow documents (Save/Clone payloads). */

export const PROMPTS_OPEN_KEY = 'AppFactory:workflow-builder:prompts-open'
export const LONG_DESC_OPEN_KEY = 'AppFactory:workflow-builder:long-desc-open'
export const PANEL_WIDTH_KEY = 'AppFactory:workflow-builder:panel-width'

export const PANEL_WIDTH_MIN = 300
export const PANEL_WIDTH_MAX = 720
export const PANEL_WIDTH_DEFAULT = 300
export const DESCRIPTION_ROWS_DEFAULT = 8

export function readJsonStored(key) {
  try {
    const raw = localStorage.getItem(key)
    return raw == null ? null : JSON.parse(raw)
  } catch {
    return null
  }
}

export function writeJsonStored(key, value) {
  try {
    if (value === null || value === undefined) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, JSON.stringify(value))
    }
  } catch {
    // Quota / disabled storage — skip.
  }
}

export function readPromptsOpenPreferred() {
  return readJsonStored(PROMPTS_OPEN_KEY) === true
}

export function writePromptsOpenPreferred(open) {
  writeJsonStored(PROMPTS_OPEN_KEY, Boolean(open))
}

export function readLongDescOpenPreferred() {
  return readJsonStored(LONG_DESC_OPEN_KEY) === true
}

export function writeLongDescOpenPreferred(open) {
  writeJsonStored(LONG_DESC_OPEN_KEY, Boolean(open))
}

export function clampPanelWidth(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return PANEL_WIDTH_DEFAULT
  return Math.min(PANEL_WIDTH_MAX, Math.max(PANEL_WIDTH_MIN, Math.round(n)))
}

export function readPanelWidth() {
  return clampPanelWidth(readJsonStored(PANEL_WIDTH_KEY))
}

export function writePanelWidth(width) {
  writeJsonStored(PANEL_WIDTH_KEY, clampPanelWidth(width))
}
