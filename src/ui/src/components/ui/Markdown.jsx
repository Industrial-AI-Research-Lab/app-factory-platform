import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { remarkMaskBrand } from '../../utils/brand'

// CommonMark reads six.__version__ as six.<strong>version</strong>. Agents write such names without backticks and
// emphasise only with asterisks, so underscore emphasis goes back to the text as written.
function remarkUnderscoresAsText() {
  return (tree, file) => {
    const source = String(file.value ?? '')
    const restore = (node) => {
      if (!node.children) return
      node.children = node.children.map((child) => {
        const start = child.position?.start.offset
        if ((child.type === 'emphasis' || child.type === 'strong') && source[start] === '_') {
          return { type: 'text', value: source.slice(start, child.position.end.offset), position: child.position }
        }
        restore(child)
        return child
      })
    }
    restore(tree)
  }
}

// Agents start answers at any heading level; lifting the shallowest one to # keeps the full type scale.
function remarkLiftHeadings() {
  return (tree) => {
    const headings = []
    const collect = (node) => {
      if (node.type === 'heading') headings.push(node)
      node.children?.forEach(collect)
    }
    collect(tree)
    if (!headings.length) return
    const shift = Math.min(...headings.map((heading) => heading.depth)) - 1
    for (const heading of headings) heading.depth -= shift
  }
}

// react-markdown hands each component its syntax-tree node, which must not reach the DOM as an attribute.
function domProps(props) {
  const rest = { ...props }
  delete rest.node
  return rest
}

const COMPONENTS = {
  h1: (props) => <h2 className="mb-3 mt-8 text-xl font-semibold leading-7 text-ink first:mt-0" {...domProps(props)} />,
  h2: (props) => <h3 className="mb-2 mt-6 text-base font-semibold text-ink first:mt-0" {...domProps(props)} />,
  h3: (props) => <h4 className="mb-2 mt-5 text-base font-medium text-ink first:mt-0" {...domProps(props)} />,
  h4: (props) => <h5 className="mb-2 mt-4 text-sm font-semibold text-graphite first:mt-0" {...domProps(props)} />,
  h5: (props) => <h6 className="mb-1 mt-3 text-sm font-medium text-graphite first:mt-0" {...domProps(props)} />,
  h6: (props) => <h6 className="mb-1 mt-3 text-sm font-medium text-graphite first:mt-0" {...domProps(props)} />,
  p: (props) => <p className="my-3 max-w-[70ch] first:mt-0 last:mb-0" {...domProps(props)} />,
  strong: (props) => <strong className="font-medium" {...domProps(props)} />,
  ul: (props) => <ul className="my-3 max-w-[70ch] list-disc space-y-1 pl-5" {...domProps(props)} />,
  ol: (props) => <ol className="my-3 max-w-[70ch] list-decimal space-y-1 pl-5" {...domProps(props)} />,
  table: (props) => (
    <div className="my-4 overflow-x-auto">
      <table className="w-full border-collapse tabular-nums" {...domProps(props)} />
    </div>
  ),
  th: (props) => <th className="border-b border-hairline py-2 pr-4 text-left text-xs font-medium text-ash" {...domProps(props)} />,
  td: (props) => <td className="border-b border-hairline py-2 pr-4 align-top" {...domProps(props)} />,
  code: ({ className, ...props }) => (
    <code className={['rounded bg-mist-soft px-1 py-0.5 font-mono text-xs text-ink', className].filter(Boolean).join(' ')} {...domProps(props)} />
  ),
  pre: (props) => (
    <pre
      className="my-4 overflow-x-auto rounded-lg bg-code-ground p-4 font-mono text-xs leading-5 text-code-fg [scrollbar-color:rgb(var(--color-code-line))_rgb(var(--color-code-ground))] selection:bg-code-selection selection:text-code-fg [&>code]:bg-transparent [&>code]:p-0 [&>code]:text-code-fg"
      {...domProps(props)}
    />
  ),
  blockquote: (props) => <blockquote className="my-3 max-w-[70ch] border-l border-hairline pl-4 text-graphite" {...domProps(props)} />,
  a: (props) => (
    <a
      className="text-info underline underline-offset-2 hover:decoration-2"
      target="_blank"
      rel="noopener noreferrer"
      {...domProps(props)}
    />
  ),
}

export default function Markdown({ children, className = '' }) {
  // break-words, not overflow-wrap:anywhere: anywhere lets a table squeeze a column below a whole word.
  return (
    <div className={['text-sm text-ink break-words', className].filter(Boolean).join(' ')}>
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkUnderscoresAsText, remarkLiftHeadings, remarkMaskBrand]} components={COMPONENTS}>
        {children}
      </ReactMarkdown>
    </div>
  )
}
