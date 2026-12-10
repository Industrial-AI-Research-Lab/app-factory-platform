import { basename } from '../../utils/filePreview'

// A generated file moved to object storage arrives with content: null; its
// bytes sit behind its archive record, never in the list item itself.
function isMovedToArchive(artifact) {
  return Boolean(artifact?.spilled)
}

export function archiveRefPath(projectId, refId, leaf) {
  return `/projects/${encodeURIComponent(projectId)}/archive/${encodeURIComponent(refId)}/${leaf}`
}

// Only the stored copy of a saved file carries a path; a tool's oversized result never does.
export function isToolOutputRef(ref) {
  return typeof ref === 'object' && ref !== null && !ref.path
}

function movedFilePath(projectId, artifact, leaf) {
  if (!artifact.archive_ref_id) {
    throw new Error(`${artifact.path} has no stored content to fetch`)
  }
  return archiveRefPath(projectId, artifact.archive_ref_id, leaf)
}

function inlineContent(artifact) {
  return artifact.content ?? JSON.stringify(artifact, null, 2)
}

export async function downloadGeneratedArtifact(artifact, projectId, { openDownload, saveBlob }) {
  if (isMovedToArchive(artifact)) {
    await openDownload(movedFilePath(projectId, artifact, 'download-url'))
    return
  }
  const blob = new Blob([inlineContent(artifact)], { type: 'text/plain;charset=utf-8' })
  saveBlob(blob, basename(artifact.path) || 'artifact.txt')
}
