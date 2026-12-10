import { useEffect, useState } from 'react'
import { maskBrand } from '../utils/brand'
import { addNotice } from '../utils_notify'
import { useTranslation } from '../localization/useTranslation'
import { useErrorMessage } from '../localization/useErrorMessage'

// Variants: info, success, warning, error
const colors = {
  info: {
    bg: 'bg-paper',
    border: 'border-hairline',
    text: 'text-ink'
  },
  success: {
    bg: 'bg-success-soft',
    border: 'border-success-line',
    text: 'text-success'
  },
  warning: {
    bg: 'bg-warning-soft',
    border: 'border-warning-line',
    text: 'text-warning'
  },
  error: {
    bg: 'bg-danger-soft',
    border: 'border-danger-line',
    text: 'text-danger'
  }
}

export default function NotificationCenter() {
  const t = useTranslation()
  const errorMessage = useErrorMessage()
  const [items, setItems] = useState([])

  useEffect(() => {
    const handler = (e) => {
      const detail = e.detail || {}
      const id = Date.now() + Math.random().toString(36).slice(2)
      const ttl = detail.ttl ?? 6000
      setItems((prev) => addNotice(prev, { id, ...detail }))
      if (ttl > 0) {
        setTimeout(() => {
          setItems((prev) => prev.filter((x) => x.id !== id))
        }, ttl)
      }
    }
    const clearHandler = () => setItems([])
    window.addEventListener('app-notify', handler)
    window.addEventListener('app-notify-clear', clearHandler)
    return () => {
      window.removeEventListener('app-notify', handler)
      window.removeEventListener('app-notify-clear', clearHandler)
    }
  }, [])

  const close = (id) => setItems((prev) => prev.filter((x) => x.id !== id))

  return (
    <div className="fixed top-3 right-3 z-50 space-y-2 w-[360px] max-w-[92vw]">
      {items.map((n) => {
        const palette = colors[n.variant] || colors.info
        const title = n.titleKey ? t(n.titleKey, n.titleParams) : n.title
        const message = n.error ? errorMessage(n.error, n.messageKey, n.messageParams)
          : n.messageKey ? t(n.messageKey, n.messageParams) : n.message
        const actionLabel = n.action?.labelKey ? t(n.action.labelKey) : n.action?.label || t('projectsUi.shared.open')
        return (
          <div key={n.id} className={`border ${palette.bg} ${palette.border} ${palette.text} rounded-lg shadow-lg p-3`}>            
            <div className="flex items-start gap-3">
              <div className="flex-1 min-w-0">
                {title && <div className="font-semibold text-sm mb-0.5 truncate">{maskBrand(title)}</div>}
                {message && <div className="text-xs opacity-90 whitespace-pre-wrap break-words">{maskBrand(message)}</div>}
                {n.action && (
                  <div className="mt-2">
                    {n.action.href ? (
                      <a href={n.action.href} className="text-info hover:decoration-2 text-xs underline">{actionLabel}</a>
                    ) : (
                      <button onClick={n.action.onClick} className="text-info hover:decoration-2 text-xs underline">{actionLabel}</button>
                    )}
                  </div>
                )}
              </div>
              <button aria-label={t('projectsUi.shared.dismissNotice')} className="text-xs opacity-70 hover:opacity-100" onClick={() => close(n.id)}>✕</button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
