// Normalizes raw artifact entries (project.artifacts / context_snapshot
// artifacts) into the tab-item shape OutputDisplay renders. Kept out of the
// component and unit-tested directly so a maskBrand() slipped in here — the
// single point every tab's content passes through before Copy/Download read
// it via activeItem?.content — fails a real assertion, not just a regex over
// the component's call sites.

import { toDisplayText } from './filePreview.js'

function guessType(p) {
  const ext = (p || '').toLowerCase().split('.').pop()
  return ext || 'text'
}

export function buildOutputItems(artifacts) {
  return artifacts.map((a, idx) => ({
    key: `${a.path || 'artifact'}-${idx}`,
    path: a.path || `artifact-${idx}.txt`,
    content: toDisplayText(a.content),
    type: a.type || guessType(a.path),
    timestamp: a.timestamp || a.created_at || '',
  }))
}
