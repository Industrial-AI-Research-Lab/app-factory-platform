import { apiFetch, apiJson, createApiError, projectIdFromApiDetail } from '../utils_api.js'
import { notify } from '../utils_notify.js'
import { approvalLabel, formatProjectTime } from './projectLaunch.js'

export async function fetchRestartPreview(projectId) {
  return apiJson(`/projects/${projectId}/restart/preview`)
}

// Not apiJson: a file-copy failure returns {error, project_id} for a project
// already created, and apiJson's Error would drop project_id.
export async function submitRestart(projectId) {
  const res = await apiFetch(`/projects/${projectId}/restart`, { method: 'POST' })
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}))
    const error = createApiError(res.status, payload)
    error.projectId = projectIdFromApiDetail(payload?.detail)
    throw error
  }
  return res.json()
}

// Navigate to the creating placeholder first, as createProject does:
// start_project can block on container provisioning, and a dialog that just
// closes invites a second click.
export async function performRestart(navigate, sourceProjectId, userPrompt) {
  const tempProjectId = 'creating-' + Date.now()
  navigate(`/monitor/${tempProjectId}?creating=true`, { state: { userPrompt } })
  try {
    const data = await submitRestart(sourceProjectId)
    navigate(`/monitor/${data.project_id}`, { replace: true })
  } catch (e) {
    notify({
      titleKey: 'projectsUi.projects.restartFailed',
      messageKey: e?.projectId ? 'projectsUi.app.attachmentUploadFailed' : undefined,
      error: e,
      variant: 'error',
      ttl: 7000,
    })
    // A file-copy failure keeps the new, file-less project: open it instead
    // of stranding it.
    navigate(`/monitor/${e?.projectId || sourceProjectId}`, { replace: true })
  }
}

// The confirm button stays clickable until React re-renders the dialog
// closed, so a fast double-click fires this twice; each dialog open builds a
// fresh guard.
export function createRestartConfirm({
  navigate,
  sourceProjectId,
  userPrompt,
  setConfirmState,
  setRestarting,
}) {
  let submitted = false
  return () => {
    if (submitted) return undefined
    submitted = true
    setConfirmState((s) => ({ ...s, open: false }))
    setRestarting(true)
    return performRestart(navigate, sourceProjectId, userPrompt).finally(() => {
      submitted = false
      setRestarting(false)
    })
  }
}

// Root can see another tenant's project, but restart always executes under
// the caller's own tenant — so the button reflects what the action will do,
// not what the viewer can see. Mirrors verify_restart_authorization.
export function canRestart(project, viewer) {
  if (!project?.tenant_id || !viewer?.tenant_id) return false
  return project.tenant_id === viewer.tenant_id
}

export function restartDisabledReason(project, viewer) {
  if (canRestart(project, viewer)) return null
  return "Restart is only available in the project's tenant"
}

function referenceLine(label, ref, options) {
  if (!ref) return null
  const time = ref.modified_after_launch ? formatProjectTime(ref.updated_at, options) || ref.updated_at : null
  const changed = ref.modified_after_launch
    ? ` (${options?.t?.('projects.confirm.restart.changed', { time }) ?? `Changed after launch, ${time}`})`
    : ''
  return `${label}: ${ref.name}${changed}`
}

function modelLine(model, t) {
  if (!model) return null
  const id = model.model_id || (t?.('projects.confirm.restart.agentModel') ?? "each agent's own (none set on the project)")
  const suffix = model.force_model ? ` (${t?.('projects.confirm.restart.forced') ?? 'forced'})` : ''
  const availability = model.available === false ? ` · ${t?.('models.unavailable') ?? 'Unavailable'}` : ''
  return `${t?.('projects.model') ?? 'Model'}: ${id}${suffix}${availability}`
}

export function buildRestartConfirmMessage(preview, options) {
  const t = options?.t
  const workflow = t?.('projects.workflow') ?? 'Workflow'
  const runConfig = t?.('projects.runConfig') ?? 'Run config'
  const mode = preview?.approval_mode
  const approval = approvalLabel(mode)
  const approvalMode = approval && t ? t(`projects.confirm.restart.approvalMode.${mode}`) : approval
  const files = preview?.files || []
  const names = files.length ? files.map((f) => f.filename).filter(Boolean).join(', ') : (t?.('projects.confirm.restart.noFiles') ?? 'none')
  const lines = [
    referenceLine(workflow, preview?.workflow, options) || `${workflow}: ${t?.('projects.confirm.restart.noWorkflow') ?? '(none)'}`,
    referenceLine(runConfig, preview?.run_config, options) || modelLine(preview?.model, t),
    `${t?.('projects.confirm.restart.approval') ?? 'Approval'}: ${approvalMode || mode || (t?.('projects.confirm.restart.defaultApproval') ?? '(default)')}`,
    `${t?.('projects.confirm.restart.files') ?? 'Files'}: ${names}`,
  ]
  return lines.filter(Boolean).join('\n')
}
