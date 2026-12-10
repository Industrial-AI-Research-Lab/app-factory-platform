import { useEffect, useState } from 'react'
import { apiFetch } from '../utils_api'
import { projectCountsPath, stateCounts } from '../utils/projectListQuery'

export default function useWorkflowProjectCounts(workflowId, refreshKey) {
  const [counts, setCounts] = useState(null)

  useEffect(() => {
    setCounts(null)
    if (!workflowId) return undefined
    let current = true
    apiFetch(projectCountsPath({ workflow: workflowId, q: '' }))
      .then((res) => (res.ok ? res.json() : null))
      .then((meta) => {
        if (current && meta) setCounts(stateCounts(meta.by_status))
      })
      .catch((e) => console.error('Failed to count workflow projects:', e))
    return () => {
      current = false
    }
  }, [workflowId, refreshKey])

  return counts
}
