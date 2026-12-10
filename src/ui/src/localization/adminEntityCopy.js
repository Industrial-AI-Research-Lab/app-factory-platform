import { maskBrand } from '../utils/brand.js'
import { API_ERROR_KEYS, localizeApiError } from './apiError.js'

export function adminApiDetail(t, error, fallbackKey = 'errors.requestFailed') {
  if (error?.translationKey) return t(error.translationKey)
  if (Object.hasOwn(API_ERROR_KEYS, error?.code ?? error?.detail?.code)) return localizeApiError(t, error)
  return maskBrand(error?.message) || t(fallbackKey)
}

const KIND_LABELS = {
  agents: 'adminUi.bundleAgents',
  workflows: 'adminUi.bundleWorkflows',
  tools: 'adminUi.bundleTools',
  run_configurations: 'adminUi.bundleRunConfigs',
  a2a_servers: 'adminUi.bundleA2a',
}

const ACTION_LABELS = {
  insert: 'adminUi.bundleActionInsert',
  update: 'adminUi.bundleActionUpdate',
  skip: 'adminUi.bundleActionSkip',
  error: 'adminUi.bundleActionError',
}

export function bundleKindLabel(t, kind) {
  return Object.hasOwn(KIND_LABELS, kind) ? t(KIND_LABELS[kind]) : kind
}

export function bundleActionLabel(t, action) {
  return t(Object.hasOwn(ACTION_LABELS, action) ? ACTION_LABELS[action] : 'adminUi.bundleActionUnknown')
}

export function agentCardName(t, agent) {
  return maskBrand(agent.display_name || agent.name) || agent.id || t('adminUi.agentConfigurations.newAgent')
}

export function agentUsageText(t, workflows) {
  return t('adminUi.usedIn', { value1: maskBrand(workflows.join(', ')) })
}

export function agentDeletePrompt(t, agent, workflows) {
  const count = typeof agent.workflow_usage_count === 'number' ? agent.workflow_usage_count : workflows.length
  const usageWarning = count > 0
    ? '\n\n⚠️ ' + t('adminUi.agentUsedInWorkflows', { count, workflows: maskBrand(workflows.join(', ')) })
    : ''
  return t('adminUi.deleteAgent', { value1: maskBrand(agent.name) || agent.id, usageWarning })
}

export function agentReloadedNotice(t, agent, replaced) {
  return t('adminUi.agentReloadedReplaced', { value1: maskBrand(agent.name) || agent.id, replaced })
}

export function toolDeletePrompt(t, tool, id) {
  return t('adminUi.deleteTool', { value1: maskBrand(tool.name) || id })
}

export function artifactFileLabels(t, filename) {
  const value1 = maskBrand(filename)
  return {
    view: t('adminUi.viewArtifact', { value1 }),
    replace: t('adminUi.chooseAReplacementFileFor', { value1 }),
  }
}

export function bundleTargetTenant(item, result) {
  return item.target_tenant_id || result.target_tenant_id
}

export function bundleApplyPrompt(t, tenant, count, writesToSystem) {
  const target = writesToSystem ? t('adminUi.bundleTenantAndSystem', { tenant }) : t('adminUi.bundleTenant', { tenant })
  return t('adminUi.applyBundleQuestion', { target }) + ' ' + t('adminUi.bundleWriteCount', { count })
}

export function inlineBundleApplyPrompt(t, tenant, count, isSystem) {
  const target = isSystem ? t('adminUi.bundleSystemCatalog') : t('adminUi.bundleTenant', { tenant })
  return t('adminUi.applyBundleQuestion', { target }) + ' ' + t('adminUi.bundleWriteCount', { count })
}

export function mcpForkPrompt(t, detail, toolId) {
  if (!detail.server_id || !Number.isInteger(detail.tool_count)) {
    return t('adminUi.hooks.createYourTenantSCopyNow', { value1: maskBrand(detail.message) })
  }

  const name = maskBrand(detail.server_id)
  const explanation = [
    toolId ? t('adminUi.mcpForkToolOnSharedServer', { tool: maskBrand(toolId), name }) : t('adminUi.mcpForkSharedServer', { name }),
    t('adminUi.mcpForkCopiesServer', { count: detail.tool_count }),
    t('adminUi.mcpForkPlatformUpdates'),
  ]
  if (!toolId) explanation.push(t('adminUi.mcpForkConnectionNextStep'))
  return t('adminUi.hooks.createYourTenantSCopyNow', { value1: explanation.join(' ') })
}

export function mcpDeleteToolPrompt(t, tool, id) {
  return t('adminUi.hooks.deleteMcpTool', { value1: maskBrand(tool.name || id) })
}

export function mcpDeleteServerPrompt(t, group, serverId, tenantId) {
  const extra = group.isZipHosted ? ' ' + t('adminUi.mcpDeleteZipExtra') : ''
  return t('adminUi.hooks.deleteMcpServerInTenantAndAll', {
    value1: maskBrand(serverId),
    value2: maskBrand(tenantId),
    length: group.tools.length,
    extra,
  })
}
