const REVERT_REASONS = {
  checkpoint_not_in_sandbox: 'This point was saved outside this sandbox, so its files cannot be restored here.',
  no_checkpoint: 'This point has no saved copy of the files.',
  restore_failed: 'Restoring the files did not finish; some files may already be back at this point.',
}

const CHANGES_REASONS = {
  checkpoint_not_in_sandbox: 'this task was recorded outside this sandbox',
  task_changes_unavailable: 'the sandbox is closed',
}

// Reverts recorded before the sandbox reported on its files carry no workspace_restored,
// so only an explicit false calls for a notice.
export function revertFilesNotice(result) {
  if (result?.workspace_restored !== false) return null
  const snapshotId = result.snapshot_id || result.snapshot?.id
  const reason = REVERT_REASONS[result.workspace_reason] || 'The sandbox did not restore its files.'
  return {
    title: result.workspace_reason === 'restore_failed' ? 'Sandbox files may not be fully reverted' : 'Sandbox files not reverted',
    message: `The project was reverted. ${reason}`,
    titleKey: result.workspace_reason === 'restore_failed' ? 'projectsUi.sandbox.revertPartial' : 'projectsUi.sandbox.revertMissing',
    messageKey: Object.hasOwn(REVERT_REASONS, result.workspace_reason)
      ? `projectsUi.sandbox.revertReason.${result.workspace_reason}`
      : 'projectsUi.sandbox.revertReason.unknown',
    variant: 'warning',
    ttl: 10000,
    key: snapshotId ? `sandbox-files-not-reverted:${snapshotId}` : undefined,
  }
}

export function taskChangesUnavailableReason(detail, status, t) {
  if (t) {
    if (status === 403) return t('projectsUi.sandbox.changesForbidden')
    if (Object.hasOwn(CHANGES_REASONS, detail?.code)) return t(`projectsUi.sandbox.changesReason.${detail.code}`)
    return t('projectsUi.sandbox.changesUnavailable')
  }
  if (status === 403) return 'you have no access to them'
  return CHANGES_REASONS[detail?.code] || 'they could not be loaded'
}
