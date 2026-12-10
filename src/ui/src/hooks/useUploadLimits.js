import { useEffect, useState } from 'react'
import { apiJson } from '../utils_api'
import { uploadLimitsFromApi } from '../utils/attachmentFiles'

let pending = null

function loadUploadLimits() {
  if (!pending) {
    pending = apiJson('/settings/upload-limits')
      .then(uploadLimitsFromApi)
      .catch(() => {
        pending = null
        return uploadLimitsFromApi(null)
      })
  }
  return pending
}

/** Shared by every mount: one fetch per page load once it succeeds; a failed fetch
 * returns the defaults and the next mount retries it. */
export function useUploadLimits() {
  const [limits, setLimits] = useState(() => uploadLimitsFromApi(null))

  useEffect(() => {
    let alive = true
    loadUploadLimits().then((value) => {
      if (alive) setLimits(value)
    })
    return () => {
      alive = false
    }
  }, [])

  return limits
}
