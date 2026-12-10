/** Single frontend source of the displayed product name (AppFactory demo facade).
 * Static UI text should import PRODUCT_NAME directly.
 * Any text/JSON coming from the backend (events, logs, errors, diagnostics)
 * must be passed through maskBrand()/maskBrandJson() at the render boundary —
 * this never touches API payloads, app state, or outgoing requests.
 */

export const PRODUCT_NAME = 'AppFactory'

// Not \b: \b treats `_` as a word char, so it misses brand mentions glued to
// an identifier like `AppFactory_274_smoke`. Bound on alnum only, so
// `_`/`-`/punctuation/string-edges all still count as edges.
const BRAND_RE = /(?<![A-Za-z0-9])(?:AppFactory|AppFactory|AppFactory)(?![A-Za-z0-9])/gi

// Ticket keys (AppFactory-312) always use this exact uppercase form and must
// stay unchanged — matched case-sensitively, so a lowercase lookalike (e.g.
// a container name like "AppFactory-312") still gets masked normally.
const TICKET_KEY_RE = /\bAppFactory-\d+\b/g

export function maskBrand(text) {
  if (typeof text !== 'string') return text

  let result = ''
  let cursor = 0
  for (const match of text.matchAll(TICKET_KEY_RE)) {
    result += text.slice(cursor, match.index).replace(BRAND_RE, PRODUCT_NAME)
    result += match[0]
    cursor = match.index + match[0].length
  }
  result += text.slice(cursor).replace(BRAND_RE, PRODUCT_NAME)

  return result
}

export function maskBrandJson(value, space = 2) {
  return maskBrand(JSON.stringify(value, null, space))
}

// String-level maskBrand() runs before Markdown is parsed, so on a link like
// `[text](https://x.AppFactory.example.com)` or a bare autolinked URL it rewrites
// the address along with the label — react-markdown then builds an <a href>
// from the already-corrupted address. This remark plugin instead masks mdast
// text/code node values after parsing, so link/image `url` (and non-display
// fields) are never touched.
function maskMdastNode(node) {
  if (!node || typeof node !== 'object') return
  if ((node.type === 'text' || node.type === 'inlineCode' || node.type === 'code') && typeof node.value === 'string') {
    node.value = maskBrand(node.value)
  }
  if (typeof node.alt === 'string') node.alt = maskBrand(node.alt)
  if (typeof node.title === 'string') node.title = maskBrand(node.title)
  if (Array.isArray(node.children)) {
    node.children.forEach(maskMdastNode)
  }
}

export function remarkMaskBrand() {
  return (tree) => { maskMdastNode(tree) }
}
