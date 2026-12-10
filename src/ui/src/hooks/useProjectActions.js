import { apiFetch, readApiError } from '../utils_api'
import { postApprovalDecision } from '../utils/approvalDecision'
import { notify } from '../utils_notify'
import { apiRepairDetail, localizeApiError } from '../localization/apiError'
import { revertFilesNotice } from '../utils/sandboxFiles'

/**
 * Custom hook for project action handlers (approve, cancel, stop, revert).
 */
export default function useProjectActions({
  projectId,
  project,
  setProject,
  pendingApproval,
  setPendingApproval,
  setStopped,
  setStoppedReasonKey,
  setIsExecuting,
  setIsReverting,
  setConfirmState,
  finalizedRef,
  refreshMessages,
  t,
}) {
  const notifyError = (titleKey, error, ttl = 6000) => notify({ titleKey, error, variant: 'error', ttl })

  const handleApproval = async (approved, message = null, reason = '') => {
    // Use message data if provided (from clicking approval card), otherwise fall back to global pendingApproval
    const approvalSource = message?.data || pendingApproval?.data
    if (!approvalSource) return

    // Get approval_id from data (single source of truth - no separate metadata)
    // Fallback to approvalSource for SSE events, then project.pending_approvals
    let currentApprovalId = message?.data?.approval_id || approvalSource?.approval_id || ''
    
    if (!currentApprovalId || currentApprovalId.includes('_')) {
      // approval_id not found or is a fake id like "projectId_requirements"
      // Try to find real approval_id from project.pending_approvals
      const gateType = message?.subtype || approvalSource?.type || ''
      const pendingList = project?.pending_approvals || []
      const match = pendingList.find(a => (a.gate_type || a.type) === gateType && a.status !== 'resolved')
      if (match?.approval_id) {
        currentApprovalId = match.approval_id
      }
    }
    
    const runId = approvalSource?.run_id || project?.active_run_id || project?.run_id || ''

    const reviewedData = message?.data || pendingApproval?.data?.data

    try {
      const body = {
        approved,
        feedback: message?.approval_feedback || reason || (approved ? 'Approved' : 'Rejected'),
        interaction_response: message?.interaction_response,
        expected_data: reviewedData,
      }
      const resp = currentApprovalId && !currentApprovalId.includes('_')
        ? await postApprovalDecision({ projectId, runId, approvalId: currentApprovalId, body })
        : await apiFetch(`/projects/${projectId}/approve/${approvalSource.type}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })

      if (!resp.ok) {
        const error = await readApiError(resp)
        const detail = apiRepairDetail(error, 404, 409)
        notify({
          titleKey: 'projectsUi.actions.approvalFailed', message: detail, error: detail ? undefined : error,
          variant: 'error', ttl: 7000,
        })
        if (refreshMessages) await refreshMessages()
        return { ok: false, error: detail || localizeApiError(t, error) }
      }

      setPendingApproval(prev => {
        if (!prev) return prev
        const activeId = prev?.data?.approval_id || ''
        if (currentApprovalId && activeId && activeId !== currentApprovalId) return prev
        return null
      })

      try {
        const type = pendingApproval?.data?.type
        if (type === 'output' && approved) {
          localStorage.setItem(`output_approved_${projectId}`, 'true')
          notify({ titleKey: 'projectsUi.actions.outputApproved', messageKey: 'projectsUi.actions.wrappingUp', variant: 'success', ttl: 2500 })
        } else if (type && !approved) {
          notify({ titleKey: 'projectsUi.actions.approvalRejected', messageKey: 'projectsUi.actions.feedbackRecorded', variant: 'warning', ttl: 2500 })
        }
      } catch (err) { console.warn('Could not display the approval confirmation:', err) }

      apiFetch(`/projects/${projectId}`).then(res => res.json()).then(data => setProject(data))
      return { ok: true }
    } catch (error) {
      console.error('Error submitting approval:', error)
      notifyError('projectsUi.actions.approvalFailed', error)
      if (refreshMessages) await refreshMessages()
      return { ok: false, error: t('projectsUi.approval.outcomeUnknown') }
    }
  }

  // The page shows the stop before the reply arrives; a refused stop must take that back.
  const undoRefusedStop = async (res, titleKey) => {
    const error = await readApiError(res)
    setStopped(false)
    setStoppedReasonKey(null)
    finalizedRef.current = false
    notifyError(titleKey, error, 7000)
  }

  const cancelProject = async () => {
    try {
      setStopped(true)
      setStoppedReasonKey('projectsUi.actions.cancelledByUser')
      setProject(prev => prev ? { ...prev, status: 'cancelled' } : prev)
      setIsExecuting(false)
      finalizedRef.current = true
      notify({ titleKey: 'projectsUi.actions.cancelled', messageKey: 'projectsUi.actions.userStopped', variant: 'warning', ttl: 4000 })
      const res = await apiFetch(`/projects/${projectId}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Cancelled by user from UI' })
      })
      if (!res.ok) await undoRefusedStop(res, 'projectsUi.actions.cancelFailed')
      apiFetch(`/projects/${projectId}`).then(r => r.json()).then(data => setProject(data))
    } catch (e) {
      notifyError('projectsUi.actions.cancelFailed', e)
    }
  }

  const doStopOnly = async () => {
    try {
      setStopped(true)
      setStoppedReasonKey('projectsUi.actions.stoppedByUser')
      setProject(prev => prev ? { ...prev, status: 'cancelled' } : prev)
      setIsExecuting(false)
      finalizedRef.current = true
      notify({ titleKey: 'projectsUi.actions.executionStopped', variant: 'warning', ttl: 4000 })
      const res = await apiFetch(`/projects/${projectId}/stop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Stopped by user' })
      })
      if (!res.ok) await undoRefusedStop(res, 'projectsUi.actions.stopFailed')
      apiFetch(`/projects/${projectId}`).then(r => r.json()).then(data => setProject(data))
    } catch (e) {
      notifyError('projectsUi.actions.stopFailed', e)
    }
  }

  const stopOnly = () => {
    setConfirmState({
      open: true,
      title: t('projects.confirm.stopTitle'),
      message: t('projects.confirm.stopDescription'),
      confirmLabel: t('projects.stop'),
      variant: 'danger',
      onConfirm: async () => { setConfirmState(s => ({ ...s, open: false })); await doStopOnly() }
    })
  }

  const doStopAndRevertToUserAction = async () => {
    try {
      setIsReverting(true)
      setStopped(true)
      setStoppedReasonKey('projectsUi.actions.stoppingAndReverting')
      notify({ titleKey: 'runEvents.reverting', messageKey: 'projectsUi.actions.restorePreviousAction', variant: 'info', ttl: 2500 })
      const resp = await apiFetch(`/projects/${projectId}/stop-and-revert-latest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Stopped and revert to previous user action' })
      })
      if (!resp.ok) {
        notifyError('runEvents.revertFailed', await readApiError(resp))
      } else {
        notify(revertFilesNotice(await resp.json().catch(() => null)) || { titleKey: 'runEvents.reverted', messageKey: 'projectsUi.actions.revertedToPreviousAction', variant: 'success', ttl: 3500 })
      }
      apiFetch(`/projects/${projectId}`).then(r => r.json()).then(data => setProject(data))
    } catch (e) {
      notifyError('runEvents.revertFailed', e)
      setIsReverting(false)
    }
  }

  const stopAndRevertPreviousUserAction = async () => {
    let data
    try {
      const resp = await apiFetch(`/projects/${projectId}/revert/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ policy: { type: 'tags', all: ['user_action'] } })
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      data = await resp.json()
    } catch (error) {
      console.warn('Could not preview revert:', error)
    }
    let message = t('projects.confirm.stopRevertDescription')
    if (data?.resolved === null) message = t('projects.confirm.revertNoPoint')
    if (data?.resolved?.label) message = t('projects.confirm.revertPoint', { label: data.resolved.label })
    if (data?.prefill_input) {
      const prompt = String(data.prefill_input).slice(0, 400)
      message += `\n\n${t('projects.confirm.revertDraft', { prompt })}`
    }
    setConfirmState({
      open: true,
      title: t('projects.confirm.stopRevertTitle'),
      message,
      confirmLabel: t('projects.stopRevert'),
      variant: 'danger',
      onConfirm: async () => { setConfirmState(s => ({ ...s, open: false })); await doStopAndRevertToUserAction() },
    })
  }

  const doRevertToSnapshot = async (id, resume = false) => {
    try {
      setIsReverting(true)
      notify({ titleKey: 'runEvents.reverting', messageKey: 'projectsUi.actions.applyingSnapshot', variant: 'info', ttl: 2500 })
      const resp = await apiFetch(`/projects/${projectId}/revert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: { type: 'snapshot', id }, resume })
      })
      if (!resp.ok) {
        notifyError('runEvents.revertFailed', await readApiError(resp))
        return
      }
      setPendingApproval(null)
      notify(revertFilesNotice(await resp.json().catch(() => null)) || { titleKey: 'runEvents.reverted', messageKey: 'projectsUi.actions.snapshotApplied', variant: 'success', ttl: 2500 })
      apiFetch(`/projects/${projectId}`).then(r => r.json()).then(data => setProject(data))
    } catch (e) {
      notifyError('runEvents.revertFailed', e)
      setIsReverting(false)
    }
  }

  const revertToSnapshot = (id, resume = false) => {
    const action = resume ? 'resume' : 'revert'
    setConfirmState({
      open: true,
      title: t(`projects.confirm.snapshot.${action}.title`),
      message: t(`projects.confirm.snapshot.${action}.description`),
      confirmLabel: t(resume ? 'projects.confirm.snapshot.resume.action' : 'chat.revert'),
      variant: 'danger',
      onConfirm: async () => { setConfirmState(s => ({ ...s, open: false })); await doRevertToSnapshot(id, resume) }
    })
  }

  const revertToLastUserMessage = async () => {
    await stopAndRevertPreviousUserAction()
  }

  return {
    handleApproval,
    cancelProject,
    doStopOnly,
    stopOnly,
    doStopAndRevertToUserAction,
    stopAndRevertPreviousUserAction,
    doRevertToSnapshot,
    revertToSnapshot,
    revertToLastUserMessage,
  }
}
