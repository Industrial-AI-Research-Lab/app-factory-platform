import {apiFetch, formatApiDetail} from '../../../utils_api.js'
import {postApprovalDecision} from '../../../utils/approvalDecision.js'

export const UNKNOWN_OUTCOME = 'Исход запроса неизвестен. Обновите карточку перед следующим решением.'

export function reviewError(code, message) { return Object.assign(new Error(message), {code}) }

export function blocksCard(error) { return error.code === 'stale_approval' || error.code === 'outcome_unknown' }

async function failure(response) {
  // A 5xx can come from a gateway that gave up while the backend still runs the refine,
  // so the decision may have landed; only the reviewer's refresh can tell.
  if (response.status >= 500) return reviewError('outcome_unknown', UNKNOWN_OUTCOME)
  let detail
  try { detail = (await response.json()).detail } catch { detail = 'Не удалось отправить решение' }
  // The server answers 409 whenever it refuses this version of the card (changed, decided,
  // or not refinable); the reviewer reloads before deciding again.
  return reviewError(response.status === 409 ? 'stale_approval' : 'request_failed', formatApiDetail(detail))
}

export async function submitReviewDecision({projectId, runId, data, action, feedback = '', selection, request = apiFetch}) {
  const approvalId = data?.approval_id
  if (!approvalId) throw reviewError('invalid_reference', 'Нет идентификатора согласования')
  const interaction = selection ? {interaction_response: {ontology_review: selection}} : {}
  let response
  try {
    response = action === 'refine'
      ? await request(`/projects/${encodeURIComponent(projectId)}/refine/${encodeURIComponent(data.gate_label || data.gate_node_id)}`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({feedback, approval_id: approvalId, expected_data: data, ...interaction}),
      })
      : await postApprovalDecision({projectId, runId, approvalId, request,
        body: {approved: action === 'approve', feedback, expected_data: data, ...interaction}})
  } catch (error) {
    throw Object.assign(reviewError('outcome_unknown', UNKNOWN_OUTCOME), {cause: error})
  }
  if (!response.ok) throw await failure(response)
  return response.json()
}
