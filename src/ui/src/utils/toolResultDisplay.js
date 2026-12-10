/**
 * A tool result whose content is JSON text carries only that text: the backend
 * keeps one copy of a result. For display only, show the structure the text
 * encodes, so the JSON reads formatted.
 */

const JSON_CONTAINER_START = /^\s*[[{]/

export function withJsonTextExpanded(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return result
  if ('data' in result || typeof result.text !== 'string') return result
  if (!JSON_CONTAINER_START.test(result.text)) return result
  try {
    return { ...result, text: JSON.parse(result.text) }
  } catch {
    return result
  }
}

export function eventDataForDisplay(data) {
  if (!data || typeof data !== 'object') return data
  const result = withJsonTextExpanded(data.result)
  return result === data.result ? data : { ...data, result }
}
