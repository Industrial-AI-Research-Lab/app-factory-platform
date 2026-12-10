import { useId, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { maskBrand, remarkMaskBrand } from '../../utils/brand'
import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'

function formatType(prop) {
  if (Array.isArray(prop.type)) return prop.type.join(' | ')
  return typeof prop.type === 'string' ? prop.type : null
}

function formatRange(prop) {
  const hasMin = typeof prop.minimum === 'number'
  const hasMax = typeof prop.maximum === 'number'
  if (hasMin && hasMax) return `${prop.minimum}–${prop.maximum}`
  if (hasMin) return `≥ ${prop.minimum}`
  if (hasMax) return `≤ ${prop.maximum}`
  return null
}

// `enabled` is flagged by name because the card's switch owns it: PluginsCard
// overwrites any `enabled` typed into the JSON with the switch position.
export function describePluginParams(configSchema) {
  const props = configSchema?.properties
  if (!props || typeof props !== 'object' || Array.isArray(props)) return []
  return Object.entries(props).map(([key, raw]) => {
    const prop = raw && typeof raw === 'object' ? raw : {}
    return {
      key,
      type: formatType(prop),
      defaultValue: 'default' in prop ? JSON.stringify(prop.default) : null,
      range: formatRange(prop),
      description: typeof prop.description === 'string' ? prop.description : '',
      setBySwitch: key === 'enabled',
    }
  })
}

// A group that places no row is dropped; if none place any, the list stays one
// untitled section rather than labelling every key "Other parameters".
export function groupPluginParams(rows, groups, otherTitle = 'Other parameters') {
  if (!Array.isArray(rows) || rows.length === 0) return []
  const byKey = new Map(rows.map((row) => [row.key, row]))
  const placed = new Set()
  const sections = []
  for (const group of Array.isArray(groups) ? groups : []) {
    const groupRows = []
    for (const key of Array.isArray(group?.keys) ? group.keys : []) {
      if (byKey.has(key) && !placed.has(key)) {
        placed.add(key)
        groupRows.push(byKey.get(key))
      }
    }
    if (groupRows.length > 0) {
      sections.push({
        title: typeof group.title === 'string' ? group.title : null,
        summary: typeof group.summary === 'string' ? group.summary : '',
        rows: groupRows,
      })
    }
  }
  if (sections.length === 0) return [{ title: null, summary: '', rows }]
  const rest = rows.filter((row) => !placed.has(row.key))
  if (rest.length > 0) sections.push({ title: otherTitle, summary: '', rows: rest })
  return sections
}

const GUIDE_MARKDOWN = {
  h3: ({ node, ...props }) => <h3 className="mt-3 mb-1 text-xs font-semibold text-ink" {...props} />,
  p: ({ node, ...props }) => <p className="mt-1.5 first:mt-0 text-xs leading-snug text-graphite" {...props} />,
  strong: ({ node, ...props }) => <strong className="font-semibold text-ink" {...props} />,
  code: ({ node, ...props }) => (
    <code className="rounded bg-mist px-1 font-mono text-xs text-ink [overflow-wrap:anywhere]" {...props} />
  ),
  ul: ({ node, ...props }) => <ul className="mt-1.5 list-disc space-y-1 pl-4" {...props} />,
  ol: ({ node, ...props }) => <ol className="mt-1.5 list-decimal space-y-1 pl-4" {...props} />,
  a: ({ node, ...props }) => <a className="text-info underline hover:text-info/80" {...props} />,
  li: ({ node, ...props }) => <li className="text-xs leading-snug text-graphite" {...props} />,
  table: ({ node, ...props }) => (
    <div className="mt-1.5 overflow-x-auto">
      <table className="w-full border-collapse text-xs" {...props} />
    </div>
  ),
  th: ({ node, ...props }) => (
    <th className="border border-hairline bg-paper px-2 py-1 text-left align-top font-semibold text-ink" {...props} />
  ),
  td: ({ node, ...props }) => (
    <td className="border border-hairline px-2 py-1 align-top leading-snug text-graphite" {...props} />
  ),
}

function ParamRow({ param }) {
  const t = useTranslation()
  const meta = [param.type, param.defaultValue !== null ? t('adminUi.pluginDefaultValue', { value: param.defaultValue }) : null, param.range]
    .filter(Boolean)
    .join(' · ')
  return (
    <div className="px-2.5 py-2">
      <dt className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <code className="font-mono text-xs text-ink break-all">{param.key}</code>
        {meta && <span className="min-w-0 break-words text-xs text-ash">{meta}</span>}
        {param.setBySwitch && <span className="text-xs text-info">{t('adminUi.setByTheSwitchAbove')}</span>}
      </dt>
      {param.description && (
        <dd className="mt-0.5 break-words text-xs leading-snug text-ash">{maskBrand(param.description)}</dd>
      )}
    </div>
  )
}

// defaultOpen exists only so tests can render the expanded panel (params/guide
// content) without simulating the toggle click; every real caller renders
// with no props, i.e. collapsed.
export default function PluginParamsReference({ schema, guide, groups, defaultOpen = false }) {
  const t = useTranslation()
  const { formatNumber } = useLocaleFormat()
  const [open, setOpen] = useState(defaultOpen)
  const panelId = useId()
  const params = describePluginParams(schema)
  const sections = groupPluginParams(params, groups, t('adminUi.otherParameters'))
  const hasGuide = typeof guide === 'string' && guide.trim() !== ''
  if (params.length === 0 && !hasGuide) return null

  const amount = formatNumber(params.length)
  const label = hasGuide
    ? params.length > 0 ? t('adminUi.pluginGuideWithParameters', { amount }) : t('adminUi.pluginGuide')
    : t('adminUi.pluginParameters', { amount })

  return (
    <div className="mt-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-1 text-xs text-ash hover:text-ink"
      >
        {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        {label}
      </button>
      {open && (
        <div id={panelId} className="mt-1.5 space-y-3">
          {hasGuide && (
            <div className="rounded border border-hairline bg-canvas px-2.5 py-2 break-words">
              <ReactMarkdown remarkPlugins={[remarkGfm, remarkMaskBrand]} components={GUIDE_MARKDOWN}>
                {guide}
              </ReactMarkdown>
            </div>
          )}
          {sections.map((section, i) => (
            <section key={i}>
              {section.title && <h3 className="text-xs font-semibold text-ink">{maskBrand(section.title)}</h3>}
              {section.summary && <p className="text-xs leading-snug text-ash">{maskBrand(section.summary)}</p>}
              <dl className="mt-1 rounded border border-hairline divide-y divide-hairline">
                {section.rows.map((p) => (
                  <ParamRow key={p.key} param={p} />
                ))}
              </dl>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
