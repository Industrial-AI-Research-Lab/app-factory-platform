import { maskBrand } from '../utils/brand.js'
import { formatApiDetail } from '../utils_api.js'

export const API_ERROR_KEYS = Object.freeze({
  invalid_credentials: 'auth.loginFailed',
  account_disabled: 'errors.accountDisabled',
  catalog_disabled: 'errors.catalogDisabled',
  catalog_preview_failed: 'errors.catalogPreviewFailed',
  catalog_sync_failed: 'errors.catalogSyncFailed',
  checkpoint_not_in_sandbox: 'errors.checkpointUnavailable',
  checkpoint_restore_outcome_unknown: 'errors.checkpointOutcomeUnknown',
  checkpoint_restore_unavailable: 'errors.checkpointUnavailable',
  checkpoint_resume_terminal: 'errors.checkpointRunEnded',
  connection_update_failed: 'errors.connectionUpdateFailed',
  duplicate_slug: 'errors.duplicateSlug',
  fork_conflict: 'errors.forkConflict',
  fork_failed: 'errors.forkFailed',
  fork_required: 'errors.forkRequired',
  mcp_tool_is_shared: 'errors.sharedTool',
  mcp_tool_not_on_server: 'errors.toolNotOnServer',
  mcp_tool_rename_forbidden: 'errors.renameForbidden',
  mcp_tools_batch_partial_rollback_failed: 'errors.toolsPartialRollbackFailed',
  mcp_tools_batch_save_failed: 'errors.toolsSaveFailed',
  mcp_tools_conflict: 'errors.toolsConflict',
  model_config_unavailable: 'errors.modelConfigUnavailable',
  model_lookup_unavailable: 'errors.modelLookupUnavailable',
  name_conflict: 'errors.nameConflict',
  preferences_storage_invalid: 'errors.preferencesStorageInvalid',
  preferences_version_conflict: 'errors.staleVersion',
  preferences_write_disabled: 'errors.preferencesWriteDisabled',
  restart_reference_missing: 'errors.restartReferenceMissing',
  stale_version: 'errors.staleVersion',
  static_workflow_delegation: 'errors.staticWorkflowDelegation',
  task_changes_unavailable: 'errors.taskChangesUnavailable',
  tenant_project_limit: 'errors.tenantProjectLimit',
  wire_name_conflict: 'errors.wireNameConflict',
  wire_name_invalid: 'errors.wireNameInvalid',
})

export function localizeApiError(t, error, fallbackKey = 'errors.requestFailed', params) {
  const code = error?.code ?? error?.detail?.code
  const key = Object.hasOwn(API_ERROR_KEYS, code) ? API_ERROR_KEYS[code] : fallbackKey
  if (code === 'tenant_project_limit') {
    const limit = error?.detail?.limit
    return Number.isSafeInteger(limit) && limit > 0 ? t(key, { replace: { limit } }) : t(fallbackKey)
  }
  return t(key, { replace: { ...error?.params, ...params } })
}

export function apiRepairDetail(error, ...statuses) {
  const code = error?.code ?? error?.detail?.code
  if (!statuses.includes(error?.status) || Object.hasOwn(API_ERROR_KEYS, code)) return undefined
  const detail = error.detail
  if (typeof detail === 'string' || Array.isArray(detail)) {
    return maskBrand(formatApiDetail(detail).trim()) || undefined
  }
  const message = typeof detail?.message === 'string' ? detail.message.trim() : ''
  const errors = Array.isArray(detail?.errors)
    ? detail.errors.filter(reason => typeof reason === 'string' && reason.trim())
    : []
  if (!message && !errors.length) return undefined
  return maskBrand(formatApiDetail({ message, errors }))
}
