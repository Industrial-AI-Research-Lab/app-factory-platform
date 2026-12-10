import { maskBrand } from '../../utils/brand.js'
import { readApiError } from '../../utils_api.js'

const TOOL_RESULTS_DIR = '.AppFactory/tool_results'

export function isToolResultPath(path) {
  return path === TOOL_RESULTS_DIR || (typeof path === 'string' && path.startsWith(`${TOOL_RESULTS_DIR}/`))
}

const KINDS = { file: 'file', directory: 'folder', symlink: 'link' }
const KIND_REASONS = { folder: 'unlistedFolder', link: 'link', other: 'notRegular' }

// The list goes inside a readable folder, so its files have rows of their own; a folder
// the sandbox cannot open by name is the only trace of what it holds.
function toRow(entry) {
  if (typeof entry?.path !== 'string' || entry.path === '') return null
  const readable = entry.readable !== false
  const kind = KINDS[entry.type] ?? 'other'
  if (kind === 'folder' && readable) return null
  // A link or special file cannot be downloaded under any name, so its row says what it
  // is rather than asking for a rename.
  const reason = kind === 'file' ? (readable ? null : 'unreadableName') : KIND_REASONS[kind]
  return {
    path: entry.path,
    kind,
    size: entry.size,
    modifiedAt: entry.modified_at,
    downloadable: reason === null,
    reason,
  }
}

export function workspaceFileView(listing) {
  if (listing?.state !== 'running' && listing?.state !== 'saved') return null
  const entries = Array.isArray(listing.entries) ? listing.entries : []
  const rows = entries.map(toRow).filter(Boolean)
  const saved = listing.state === 'saved'
  return {
    files: rows.filter((row) => !isToolResultPath(row.path)),
    toolResults: rows.filter((row) => isToolResultPath(row.path)),
    truncated: listing.truncated === true,
    limit: Number.isInteger(listing.limit) && listing.limit > 0 ? listing.limit : entries.length,
    saved,
    savedAt: saved ? listing.saved_at ?? null : null,
  }
}

export function stoppedSavedAt(listing) {
  return listing?.state === 'closed' && listing.saved_at ? listing.saved_at : null
}

export function hasWorkspaceRows(view) {
  return Boolean(view && (view.files.length > 0 || view.toolResults.length > 0 || view.truncated))
}

// The ZIP leaves the tool results out, so a list of only those offers it just for the
// attachments; the saved files of a stopped project are offered unseen. A sandbox that is
// there but cannot be read would refuse it.
export function archiveAvailable(workspace, attachmentCount) {
  const view = workspace?.view
  if (view) return attachmentCount > 0 || view.truncated || view.files.some((row) => row.downloadable)
  if (workspace?.status !== 'ready') return false
  const state = workspace.listing?.state
  if (state === 'closed') return Boolean(workspace.listing.saved_at)
  return state === 'none' && attachmentCount > 0
}

export function rowsMatching(rows, query) {
  if (!query) return rows
  return rows.filter((row) => maskBrand(row.path).toLowerCase().includes(query))
}

export function listedFileCount(view) {
  return view ? view.files.length + view.toolResults.length : 0
}

// A stopped project's saved files are offered without being listed, so no count holds them.
export function workspaceFilesUncounted(workspace) {
  if (workspace?.view) return false
  return !workspace?.listing || Boolean(stoppedSavedAt(workspace.listing))
}

function workspaceFilesPath(projectId) {
  return `/projects/${encodeURIComponent(projectId)}/workspace/files`
}

export function workspaceArchiveLinkPath(projectId) {
  return `/projects/${encodeURIComponent(projectId)}/workspace/archive/download-url`
}

export async function fetchWorkspaceListing(projectId, fetchFn, { saved = false } = {}) {
  const res = await fetchFn(`${workspaceFilesPath(projectId)}${saved ? '?saved=1' : ''}`)
  if (!res.ok) throw await readApiError(res)
  return res.json()
}

// A failed refresh forgets the old list: kept, it would go on counting in the badge and
// offering the ZIP while the section shows an error in place of the files.
export function createListingLoader(fetchListing, publish) {
  let generation = 0
  let listing = null
  let saved = false
  let active = false
  const read = async (fromSaved) => {
    const current = ++generation
    saved = fromSaved
    publish({ status: 'loading', listing, error: null, saved })
    try {
      const next = await fetchListing({ saved })
      if (current !== generation) return
      listing = next
      publish({ status: 'ready', listing, error: null, saved })
    } catch (error) {
      if (current !== generation) return
      listing = null
      publish({ status: 'error', listing, error, saved })
    }
  }
  const loader = {
    reload: () => read(saved),
    showSaved: () => read(true),
    forget() {
      generation += 1
      listing = null
      saved = false
      publish({ status: 'ready', listing, error: null, saved })
    },
    // The project's sandbox opened or was saved and removed, a revert put older files in it, or
    // the page reconnected and may have missed such news: what was read can be gone. The saved
    // files are not read again on their own, since that opens a sandbox.
    changed() {
      loader.forget()
      if (active) return read(false)
    },
    // A list of saved files stays until the sandbox changes, for the same reason.
    setActive(value) {
      const opening = value && !active
      active = value
      if (opening && listing?.state !== 'saved') return read(false)
    },
    dispose() {
      generation += 1
    },
  }
  return loader
}

// The route needs the Authorization header, so there is no link to hand the browser:
// the bytes come through fetch and are saved as they arrived.
export async function downloadWorkspaceFile(projectId, path, { fetchFn, saveBlob, saved = false }) {
  const query = `path=${encodeURIComponent(path)}${saved ? '&saved=1' : ''}`
  const res = await fetchFn(`${workspaceFilesPath(projectId)}/content?${query}`)
  if (!res.ok) throw await readApiError(res)
  saveBlob(await res.blob(), path.split('/').pop())
}

const SANDBOX_DID_NOT_ANSWER = 'projectsUi.workspaceFiles.noAnswer'
const SAVED_FILES_BUSY = 'projectsUi.workspaceFiles.savedBusy'
const REQUEST_FAILED = 'errors.requestFailed'
const DOWNLOAD_ERROR_KEYS = {
  400: 'projectsUi.workspaceFiles.downloadRefused',
  404: 'projectsUi.workspaceFiles.downloadMissing',
  409: 'projectsUi.workspaceFiles.downloadStopped',
  429: SAVED_FILES_BUSY,
  502: SANDBOX_DID_NOT_ANSWER,
}
const LIST_ERROR_KEYS = { 429: SAVED_FILES_BUSY, 502: SANDBOX_DID_NOT_ANSWER }

export function downloadErrorKey(error) {
  return DOWNLOAD_ERROR_KEYS[error?.status] ?? REQUEST_FAILED
}

export function listErrorKey(error) {
  return LIST_ERROR_KEYS[error?.status] ?? REQUEST_FAILED
}
