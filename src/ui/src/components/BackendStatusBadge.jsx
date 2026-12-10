import { useTranslation } from '../localization/useTranslation'
import { useEffect, useState } from 'react'
import { apiUrl } from '../utils_api'

function BackendStatusBadge() {
  const t = useTranslation()
  const [api, setApi] = useState('checking')
  const [mongo, setMongo] = useState('checking')
  const [container, setContainer] = useState('checking')

  function colorFor(s) {
    if (s === 'up') return 'bg-success'
    if (s === 'down') return 'bg-danger'
    if (s === 'disabled') return 'bg-ash'
    return 'bg-warning'
  }

  function labelFor(kind, s) {
    if (s === 'up') return t('projectsUi.backendStatusBadge.connected')
    if (s === 'down') return t(kind === 'api' ? 'projectsUi.backendStatusBadge.disconnected' : 'projectsUi.backendStatusBadge.down')
    if (kind === 'container' && s === 'disabled') return t('projectsUi.backendStatusBadge.disabled')
    return t('projectsUi.backendStatusBadge.checking')
  }

  async function checkOnce() {
    // Call /health/details to get full status (API, MongoDB, Container)
    const controller = new AbortController()
    const id = setTimeout(() => controller.abort(), 4000)
    try {
      const r = await fetch(apiUrl('/health/details'), { signal: controller.signal })
      if (r.ok) {
        const data = await r.json()
        setApi(data.api?.status || 'down')
        setMongo(data.mongodb?.status || 'down')
        setContainer(data.sandbox?.status || data.container_use?.status || 'down')
      } else {
        setApi('down')
        setMongo('down')
        setContainer('down')
      }
    } catch (_) {
      setApi('down')
      setMongo('down')
      setContainer('down')
    } finally {
      clearTimeout(id)
    }
  }

  useEffect(() => {
    checkOnce()
    const iv = setInterval(checkOnce, 10000)
    return () => clearInterval(iv)
  }, [])

  return (
    <div className="inline-flex items-center gap-4 px-2 py-1 rounded-md bg-mist-soft border border-hairline">
      <div className="inline-flex items-center gap-2">
        <span className={`inline-block w-2 h-2 rounded-full ${colorFor(api)}`}></span>
        <span className="text-xs text-ink">API: {labelFor('api', api)}</span>
      </div>
      <div className="inline-flex items-center gap-2">
        <span className={`inline-block w-2 h-2 rounded-full ${colorFor(mongo)}`}></span>
        <span className="text-xs text-ink">MongoDB: {labelFor('mongo', mongo)}</span>
      </div>
      <div className="inline-flex items-center gap-2">
        <span className={`inline-block w-2 h-2 rounded-full ${colorFor(container)}`}></span>
        <span className="text-xs text-ink">{t('projectsUi.backendStatusBadge.container')}{' '}{labelFor('container', container)}</span>
      </div>
    </div>
  )
}

export default BackendStatusBadge
