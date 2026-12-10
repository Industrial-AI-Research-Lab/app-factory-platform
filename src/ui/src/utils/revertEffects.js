/**
 * The Events log stays intact for both live and replayed reverts; this selects
 * the other UI effects.
 */
export function revertSideEffects(isLiveRevert) {
  return {
    resetCurrentActivity: isLiveRevert,
    announceReverted: isLiveRevert,
    applyPrefill: isLiveRevert,
    resetComposer: isLiveRevert,
  }
}

// A refused revert ends in `project_revert_failed` and never sends
// `project_reverted`, so both outcomes must close the live window.
export function liveRevertInFlight(wasInFlight, eventType) {
  if (eventType === 'project_reverting') return true
  if (eventType === 'project_reverted' || eventType === 'project_revert_failed') return false
  return wasInFlight
}

// A chat revert keeps running on the server when its page reloads, and it
// deletes the message it restores, so the reloaded tab gets the text from here.
const revertDraftKey = (projectId) => `revert_draft_${projectId}`

export function saveRevertDraft(projectId, text) {
  try { sessionStorage.setItem(revertDraftKey(projectId), text || '') } catch {}
}

export function takeRevertDraft(projectId) {
  try {
    const text = sessionStorage.getItem(revertDraftKey(projectId)) || ''
    sessionStorage.removeItem(revertDraftKey(projectId))
    return text
  } catch {
    return ''
  }
}
