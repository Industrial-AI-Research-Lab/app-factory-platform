import { stripTrailingCommasForMcpJson } from '../../utils/mcp_cursor_preset.js'
export { groupToolsByServer, isZipHostedMcpGroup, isHttpConnectionSettingsGroup } from './mcpServerGroups.js'

export function parseEnvVars(raw) {
  if (!raw || !raw.trim()) return null
  const result = {}
  for (const pair of raw.split(',')) {
    const idx = pair.indexOf('=')
    if (idx < 1) continue
    const k = pair.slice(0, idx).trim()
    const v = pair.slice(idx + 1).trim()
    if (k) result[k] = v
  }
  return Object.keys(result).length ? result : null
}

export function parseCmdArgs(raw) {
  if (!raw || !raw.trim()) return null
  return raw.trim().split(/\s+/).filter(Boolean)
}

export function mcpLaunchFields(form, connectMode) {
  if (connectMode !== 'docker') return {}

  const image = form.image.trim() || null
  const dockerFields = {
    image,
    docker_env_vars: parseEnvVars(form.docker_env_vars_raw),
    docker_cmd_args: parseCmdArgs(form.docker_cmd_args_raw),
  }
  if (image) return dockerFields

  return {
    ...dockerFields,
    command: form.command.trim() || null,
    command_args: parseCmdArgs(form.command_args_raw),
    command_env: parseEnvVars(form.command_env_raw),
  }
}

export function hasWhitespace(value) {
  return /\s/.test(String(value || ''))
}

export function emptyDiscoverForm() {
  return {
    server_id: '',
    mode: 'http',
    timeout_seconds: 30,
    mcp_runtime_scope: 'project',
    mcp_idle_timeout: '',
    mcp_on_project_complete: 'remove',
    mcp_source: '',
    endpoint: '',
    headers: [],
    image: '',
    docker_env_vars_raw: '',
    docker_cmd_args_raw: '',
    command: '',
    command_args_raw: '',
    command_env_raw: '',
  }
}

export function emptyMcpToolForm() {
  return {
    id: '',
    name: '',
    rpc_name: '',
    description: '',
    short_description: '',
    long_description: '',
    category: 'mcp',
    source: 'mcp_server',
    mcp_server: '',
    enabled: true,
    mcp_runtime_scope: 'project',
    mcp_idle_timeout: '',
    mcp_on_project_complete: 'remove',
  }
}

export function isMcpTool(tool) {
  return tool?.source === 'mcp_server'
}

/** Wire blank category arrives as __unassigned__; MCP UI shows mcp. */
export function mcpCategoryLabel(category) {
  const trimmed = String(category ?? '').trim()
  if (!trimmed || trimmed === '__unassigned__') return 'mcp'
  return trimmed
}

const HEALTH_LABELS = {
  ok: 'adminUi.mcpHealthOk',
  error: 'adminUi.mcpHealthError',
  skipped: 'adminUi.mcpHealthSkipped',
  policy_blocked: 'adminUi.mcpHealthBlocked',
  not_found: 'adminUi.mcpHealthNotFound',
}

export function healthStatusLabel(status, t) {
  return Object.hasOwn(HEALTH_LABELS, status) ? t(HEALTH_LABELS[status]) : status || '—'
}

export function healthStatusColor(status) {
  if (status === 'ok') return 'text-success'
  if (status === 'policy_blocked' || status === 'skipped') return 'text-warning'
  if (status === 'not_found') return 'text-ash'
  return 'text-danger'
}

export { aggregateServerHealthRow, healthRuntimeKey, mergeHealthResult } from './healthMerge.js'

export function upsertServerIntoCursorJsonText(rawText, form) {
  const baseText = (rawText || '').trim() || '{"mcpServers": {}}'
  let parsed
  try {
    parsed = JSON.parse(stripTrailingCommasForMcpJson(baseText))
  } catch {
    parsed = { mcpServers: {} }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) parsed = { mcpServers: {} }
  if (!parsed.mcpServers || typeof parsed.mcpServers !== 'object' || Array.isArray(parsed.mcpServers)) {
    parsed.mcpServers = {}
  }
  const sid = String(form.server_id || '').trim()
  if (!sid) return JSON.stringify(parsed, null, 2)
  const timeoutMs = Math.max(1, Number(form.timeout_seconds) || 30) * 1000
  let entry = {}
  if (form.mode === 'stdio') {
    if (String(form.image || '').trim()) {
      entry = {
        image: String(form.image || '').trim(),
        args: parseCmdArgs(form.docker_cmd_args_raw) || [],
        env: parseEnvVars(form.docker_env_vars_raw) || {},
        timeout: timeoutMs,
        disabled: false,
      }
    } else if (String(form.command || '').trim()) {
      entry = {
        command: String(form.command || '').trim(),
        args: parseCmdArgs(form.command_args_raw) || [],
        env: parseEnvVars(form.command_env_raw) || {},
        timeout: timeoutMs,
        disabled: false,
      }
    } else {
      entry = { timeout: timeoutMs, disabled: false }
    }
  } else {
    entry = {
      url: String(form.endpoint || '').trim(),
      transport: form.mode === 'streamable-http' ? 'streamable-http' : 'http',
      timeout: timeoutMs,
      disabled: false,
    }
    const hdrs = (form.headers || []).filter(h => (h.name || '').trim())
    if (hdrs.length) {
      const hobj = {}
      for (const h of hdrs) hobj[String(h.name).trim()] = String(h.value || '')
      entry.headers = hobj
    }
  }
  parsed.mcpServers[sid] = entry
  return JSON.stringify(parsed, null, 2)
}
