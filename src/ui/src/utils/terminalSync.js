export function terminalSyncMatches(event, project) {
  const data = event?.data
  return Boolean(
    data?.transition_id &&
    data?.attempt_id &&
    data?.run_id &&
    project?.terminal_transition_id === data.transition_id &&
    project?.terminal_attempt_id === data.attempt_id &&
    project?.current_run_id === data.run_id &&
    project?.status === data.status
  )
}

export function terminalSyncCanApply(event, project, startedAtRequest, currentStarted) {
  return startedAtRequest === currentStarted &&
    terminalSyncMatches(event, project) &&
    (!currentStarted || event?.event_id > currentStarted)
}
