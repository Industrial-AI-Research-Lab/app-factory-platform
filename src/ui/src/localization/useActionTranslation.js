import { useCallback, useEffect, useRef } from 'react'
import { useTranslation } from './useTranslation.js'

export function useActionTranslation() {
  const t = useTranslation()
  const current = useRef(t)
  useEffect(() => { current.current = t }, [t])
  return useCallback((...args) => current.current(...args), [])
}
