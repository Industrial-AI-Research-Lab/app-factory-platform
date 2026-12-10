/**
 * A response for an earlier project or run can resolve after the switch; it
 * must not overwrite the new run's chat.
 */
export function messagesFetchStillCurrent(requested, current) {
  if (!requested || !current) return false
  if (requested.projectId !== current.projectId) return false
  return (requested.runId || null) === (current.runId || null)
}
