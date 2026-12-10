import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch, readApiError } from '../utils_api'
import { projectCountsPath, projectListPath, stateCounts } from '../utils/projectListQuery'

const CLOSE_REASON = 'Closed from the Projects page'

export async function closeProject(projectId) {
  const res = await apiFetch(`/projects/${projectId}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: CLOSE_REASON }),
  })
  if (!res.ok) {
    throw await readApiError(res)
  }
}

export default function useProjectList(filters) {
  const { workflow, state, q } = filters
  const [projects, setProjects] = useState([])
  const [total, setTotal] = useState(null)
  const [nextOffset, setNextOffset] = useState(null)
  const [counts, setCounts] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState(null)
  // A reply to filters the user has already changed must not overwrite the newer list.
  const latest = useRef(0)

  const load = useCallback(async () => {
    const request = ++latest.current
    const current = { workflow, state, q }
    setLoading(true)
    setError(null)
    try {
      const [listRes, countsRes] = await Promise.all([
        apiFetch(projectListPath(current)),
        apiFetch(projectCountsPath(current)),
      ])
      if (!listRes.ok) throw await readApiError(listRes)
      const page = await listRes.json()
      const meta = countsRes.ok ? await countsRes.json().catch(() => null) : null
      if (request !== latest.current) return
      setProjects(page.projects || [])
      setTotal(page.total)
      setNextOffset(page.next_offset ?? null)
      setCounts(meta ? stateCounts(meta.by_status) : null)
    } catch (e) {
      console.error('Failed to load projects:', e)
      if (request === latest.current) setError(e)
    } finally {
      if (request === latest.current) setLoading(false)
    }
  }, [workflow, state, q])

  const loadMore = useCallback(async () => {
    if (nextOffset == null) return
    const request = latest.current
    setLoadingMore(true)
    try {
      const res = await apiFetch(projectListPath({ workflow, state, q }, { offset: nextOffset }))
      if (!res.ok) throw await readApiError(res)
      const page = await res.json()
      if (request !== latest.current) return
      setProjects((prev) => [...prev, ...(page.projects || [])])
      setTotal(page.total)
      setNextOffset(page.next_offset ?? null)
    } catch (e) {
      console.error('Failed to load more projects:', e)
      if (request === latest.current) setError(e)
    } finally {
      setLoadingMore(false)
    }
  }, [workflow, state, q, nextOffset])

  useEffect(() => {
    load()
  }, [load])

  return { projects, total, nextOffset, counts, loading, loadingMore, error, reload: load, loadMore }
}
