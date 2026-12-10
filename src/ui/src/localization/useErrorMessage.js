import { useCallback } from 'react'
import { localizeApiError } from './apiError.js'
import { useTranslation } from './useTranslation.js'

export function useErrorMessage() {
  const t = useTranslation()
  return useCallback((error, fallbackKey, params) => localizeApiError(t, error, fallbackKey, params), [t])
}
