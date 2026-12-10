export function formatModelPrice(amount, { locale = 'en', unknown = 'Unknown', minimumFractionDigits = 0 } = {}) {
  if (!Number.isFinite(amount) || amount < 0) return unknown
  const notation = (amount > 0 && amount < 1e-20) || amount >= 1e21 ? 'scientific' : 'standard'
  return new Intl.NumberFormat(locale, {
    style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', notation,
    minimumFractionDigits, maximumFractionDigits: 20,
  }).format(amount)
}

export function modelPriceSourceKey(source) {
  switch (source) {
    case 'provider': return 'models.source.provider'
    case 'openrouter_ref': return 'models.source.openrouter_ref'
    case 'manual': return 'models.source.manual'
    default: return 'models.source.unknown'
  }
}
