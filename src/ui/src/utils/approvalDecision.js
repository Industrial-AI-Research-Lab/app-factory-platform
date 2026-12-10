import {apiFetch} from '../utils_api.js'

export function approvalResolvePath(projectId, runId, approvalId) {
  const base = `/projects/${encodeURIComponent(projectId)}`
  const scope = runId ? `/runs/${encodeURIComponent(runId)}` : ''
  return `${base}${scope}/approvals/${encodeURIComponent(approvalId)}/resolve`
}

export function postApprovalDecision({projectId, runId, approvalId, body, request = apiFetch}) {
  return request(approvalResolvePath(projectId, runId, approvalId), {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  })
}
