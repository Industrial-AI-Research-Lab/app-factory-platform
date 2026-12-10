export function modelReasoning(model) {
  return typeof model?.is_reasoning === 'boolean' ? model.is_reasoning : null
}

function knownPrice(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

export function filterPreviewModels(models, { q, provider, reasoning, free, maxOutputPrice, sortBy, sortDir = 'asc' } = {}) {
  const needle = q?.toLocaleLowerCase()
  const result = models.filter(model => {
    if (needle && !['id', 'name', 'provider', 'description'].some(field => String(model[field] || '').toLocaleLowerCase().includes(needle))) return false
    if (provider && String(model.provider || '').toLocaleLowerCase() !== provider.toLocaleLowerCase()) return false
    if (reasoning != null && modelReasoning(model) !== reasoning) return false
    if (free === true && model.is_free !== true) return false
    if (free === false && ![model.input_price, model.output_price].some(price => knownPrice(price) && price > 0)) return false
    return maxOutputPrice == null || (knownPrice(model.output_price) && model.output_price <= maxOutputPrice)
  })
  if (!sortBy) return result
  const direction = sortDir === 'desc' ? -1 : 1
  return result.sort((a, b) => {
    const priceSort = sortBy === 'input_price' || sortBy === 'output_price'
    const aValue = priceSort ? a[sortBy] : String(a[sortBy] || a.id).toLocaleLowerCase()
    const bValue = priceSort ? b[sortBy] : String(b[sortBy] || b.id).toLocaleLowerCase()
    if (priceSort) {
      if (knownPrice(aValue) !== knownPrice(bValue)) return knownPrice(aValue) ? -1 : 1
      if (!knownPrice(aValue)) return String(a.id).localeCompare(String(b.id))
    }
    const order = aValue < bValue ? -1 : aValue > bValue ? 1 : String(a.id).localeCompare(String(b.id))
    return direction * order
  })
}
