export function recoveryResultMessage(data, t) {
  const mode = data?.recovery_mode
  const total = data?.files_restored || 0
  if (mode === 'reattach' || mode === 'snapshot') {
    return t ? t('projectMisc.recovery.savedState') : 'Environment opened in its saved state — nothing was overwritten.'
  }
  if (mode === 'database') {
    const restored = t ? t('projectMisc.recovery.database', { total }) : `Environment rebuilt from the saved copies: ${total} files restored.`
    const missing = (data.errors || []).map((error) => error.path).filter(Boolean)
    if (missing.length === 0) return restored
    const paths = missing.join(', ')
    return `${restored} ${t ? t('projectMisc.recovery.missing', { paths }) : `Not restored, their stored copies are gone: ${paths}.`}`
  }
  return t ? t('projectMisc.recovery.restored', { total }) : `Environment restored! ${total} files recovered.`
}

export function recoveryBannerMessage(data, t) {
  return data?.status === 'simulated'
    ? t('projectMisc.recovery.simulated')
    : recoveryResultMessage(data, t)
}

export function recoveryOutcome(data) {
  if (data?.status === 'ready' || data?.status === 'simulated') return { success: true }
  return { success: false, error: data?.reason || 'Recovery failed' }
}
