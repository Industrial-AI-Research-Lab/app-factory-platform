import { cleanAgentName } from './eventFacets.js'

const ROUND_RETRY = 'agent.streaming.round.retry'
const REPLY_INCOMPLETE = 'agent.streaming.reply.incomplete'

export const isIncompleteReplyNotice = (type, data) =>
  type === REPLY_INCOMPLETE || (type === ROUND_RETRY && data?.reason === 'incomplete_reply')

const describeShortfall = (d, t) => {
  const billed = Number.isFinite(d.billed_output_tokens) ? d.billed_output_tokens : null
  if (billed == null) return ''
  if (d.kind === 'blank') return t ? t('runEvents.reply.blankDetail', { billed }) : `: empty, ${billed} tokens billed`
  const received = Number.isFinite(d.received_chars) ? d.received_chars : 0
  return t ? t('runEvents.reply.shortfall', { billed, received }) : `: ${billed} tokens billed, ${received} characters received`
}

export const incompleteReplyLabel = (type, data, t) => {
  if (!isIncompleteReplyNotice(type, data)) return null
  const d = data || {}
  const round = d.round != null ? (t ? t('runEvents.reply.round', { round: d.round }) : ` (round ${d.round})`) : ''
  const detail = `${round}${describeShortfall(d, t)}`
  if (t) return t(type === ROUND_RETRY ? 'runEvents.reply.retry' : d.kind === 'blank' ? 'runEvents.reply.blank' : 'runEvents.reply.incomplete', { detail })
  if (type === ROUND_RETRY) return `Incomplete reply${detail} — asking the model again`
  if (d.kind === 'blank') return `Still no reply after re-send${detail}`
  return `Reply still incomplete after re-send${detail} — result may be missing work`
}

export const incompleteReplyToast = (type, data, t) => {
  const message = incompleteReplyLabel(type, data, t)
  if (!message) return null
  const agent = cleanAgentName(data?.agent_id)
  if (t) return {
    titleKey: type === ROUND_RETRY ? 'runEvents.reply.retryTitle' : data?.kind === 'blank' ? 'runEvents.reply.blankTitle' : 'runEvents.reply.incompleteTitle',
    titleParams: { agent },
    message,
  }
  let title = `Result may be incomplete: ${agent}`
  if (type === ROUND_RETRY) title = `Incomplete reply from ${agent}`
  else if (data?.kind === 'blank') title = `No reply from ${agent}`
  return { title, message }
}
