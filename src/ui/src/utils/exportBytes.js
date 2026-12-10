// The one place raw artifact/file bytes leave the app via Download/Copy.
// Never mask here: masking rewrites brand mentions unevenly (only ones
// bounded by non-identifier characters match), corrupting real code such as
// import statements. Every Download/Copy call site must call one of these
// with the raw content inline, not through a local variable a later edit
// could quietly reassign to a masked value.

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function downloadTextFile(content, filename) {
  triggerBlobDownload(new Blob([content ?? ''], { type: 'text/plain;charset=utf-8' }), filename)
}

export async function copyTextToClipboard(content) {
  await navigator.clipboard.writeText(content ?? '')
}
