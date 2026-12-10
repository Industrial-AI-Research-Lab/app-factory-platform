import { useEffect, useState } from 'react'
import { apiFetch } from '../utils_api'
import { workflowOptions } from '../utils/projectListQuery'

export default function useWorkflowOptions(isRoot) {
  const [options, setOptions] = useState([])

  useEffect(() => {
    let current = true
    apiFetch(isRoot ? '/configurations/workflows/?all_tenants=true' : '/configurations/workflows/')
      .then((res) => (res.ok ? res.json() : []))
      .then((list) => {
        if (current && Array.isArray(list)) setOptions(workflowOptions(list, { withTenant: isRoot }))
      })
      .catch((e) => console.error('Failed to load workflows:', e))
    return () => {
      current = false
    }
  }, [isRoot])

  return options
}
