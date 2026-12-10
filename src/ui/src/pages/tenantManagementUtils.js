export const SYSTEM_TENANTS = new Set(['__root__', '__system__'])

function parseOptionalInt(value) {
  if (value === '' || value == null) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null
}

function normalizePlugins(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function clonePlugins(value) {
  try {
    return JSON.parse(JSON.stringify(normalizePlugins(value)))
  } catch {
    return {}
  }
}

export function normalizeSettings(raw = {}) {
  const plugins = normalizePlugins(raw.plugins)
  const normalized = {
    default_model: raw.default_model || '',
    assistant_model: raw.assistant_model || null,
    assistant_enabled: raw.assistant_enabled === true,
    max_concurrent_projects: raw.max_concurrent_projects ?? '',
    plugins,
  }
  return {
    ...normalized,
    // Deep-clone plugins for the diff baseline: the Plugins card edits
    // form.plugins immutably, but a shared ref would still let a stray
    // in-place mutation corrupt the "changed?" comparison in buildSettingsPayload.
    _original: { ...normalized, plugins: clonePlugins(plugins) },
  }
}

export function buildSettingsPayload(form) {
  const payload = {}
  const original = form?._original || {}
  if (form.assistant_enabled !== (original.assistant_enabled ?? false)) {
    payload.assistant_enabled = form.assistant_enabled
  }
  if (form.assistant_model && (form.assistant_model.model_id !== original.assistant_model?.model_id || form.assistant_model.connection_slug !== original.assistant_model?.connection_slug)) {
    payload.assistant_model = form.assistant_model
  }

  if (form.default_model && form.default_model !== original.default_model) {
    payload.default_model = form.default_model
  }

  const maxConcurrentProjects = parseOptionalInt(form.max_concurrent_projects)
  const originalMaxConcurrentProjects = parseOptionalInt(original.max_concurrent_projects)
  if (maxConcurrentProjects != null && maxConcurrentProjects !== originalMaxConcurrentProjects) {
    payload.max_concurrent_projects = maxConcurrentProjects
  }

  // The PUT replaces the whole `plugins` section (top-level merge), so when it
  // changed we send the ENTIRE object the card produced — a delta would wipe
  // the plugins the user didn't touch.
  const plugins = normalizePlugins(form.plugins)
  const originalPlugins = normalizePlugins(original.plugins)
  if (JSON.stringify(plugins) !== JSON.stringify(originalPlugins)) {
    payload.plugins = plugins
  }

  return payload
}
