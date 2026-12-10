import { useEffect, useMemo, useState } from 'react'
import { apiFetch } from '../../utils_api'
import { createListingLoader, fetchWorkspaceListing, workspaceFileView } from './workspaceFiles'

const SKIP = () => {}

export default function useWorkspaceFiles(projectId, { active, sandboxNonce, revertNonce }) {
  const listable = !projectId.startsWith('creating-')
  const [state, setState] = useState(() => ({ status: listable ? 'idle' : 'ready', listing: null, error: null, saved: false }))
  const loader = useMemo(
    () => createListingLoader((options) => fetchWorkspaceListing(projectId, apiFetch, options), setState),
    [projectId],
  )

  useEffect(() => () => loader.dispose(), [loader])
  // One effect for both: a revert's event and the close that follows it can land in one
  // render, and a second effect forgetting the list would drop the read the first started.
  useEffect(() => {
    if (sandboxNonce || revertNonce) loader.changed()
  }, [sandboxNonce, revertNonce, loader])
  useEffect(() => {
    loader.setActive(active && listable)
  }, [active, listable, loader])

  const view = useMemo(() => workspaceFileView(state.listing), [state.listing])
  return {
    ...state,
    view,
    reload: listable ? loader.reload : SKIP,
    showSaved: listable ? loader.showSaved : SKIP,
  }
}
