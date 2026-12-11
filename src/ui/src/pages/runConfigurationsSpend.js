export function normalizeSpendLimitUsd(value) {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function spendLimitPutFields(current, loaded) {
  const spend = normalizeSpendLimitUsd(current)
  if (spend !== normalizeSpendLimitUsd(loaded)) {
    return { spend_limit_usd: spend }
  }
  return {}
}

export function withSpendLimitPutFields(payload, current, loaded) {
  return Object.assign(payload, spendLimitPutFields(current, loaded))
}

export function buildRunConfigPutBody({
  name,
  descriptions,
  is_default,
  approval_mode,
  models,
  agent_configs,
  spendLimitUsd,
  loadedSpendLimitUsd,
}) {
  const body = {
    name,
    ...descriptions,
    is_default: !!is_default,
    approval_mode: approval_mode || null,
    models: models || {},
    agent_configs,
  }
  return withSpendLimitPutFields(body, spendLimitUsd, loadedSpendLimitUsd)
}
