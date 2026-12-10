import { useTranslation } from '../localization/useTranslation'
import { useMemo, useState, useCallback } from 'react'
import { Download, Clipboard } from 'lucide-react'
import Button from './ui/Button'
import { notify } from '../utils_notify'
import { basename, monacoLanguage } from '../utils/filePreview'
import { maskBrand } from '../utils/brand'
import { downloadTextFile, copyTextToClipboard } from '../utils/exportBytes'
import { buildOutputItems } from '../utils/outputItems'
import Editor from '../localization/LocalizedCodeEditor'

export default function OutputDisplay({ data }) {
  const t = useTranslation()
  // Approval gate payloads (workflow_engine._handle_approval_gate) nest the
  // file list under `data.context_snapshot.artifacts`. Older / direct callers
  // pass `data.artifacts`. Accept either so we don't render an empty card
  // when the data is actually present.
  const artifacts = Array.isArray(data?.artifacts)
    ? data.artifacts
    : Array.isArray(data?.context_snapshot?.artifacts)
      ? data.context_snapshot.artifacts
      : []
  const items = useMemo(() => buildOutputItems(artifacts), [artifacts])

  const [active, setActive] = useState(items[0]?.key)
  const activeItem = useMemo(() => items.find(i => i.key === active) || items[0], [items, active])

  const copyActive = useCallback(async () => {
    try {
      // Raw bytes — see exportBytes.js.
      await copyTextToClipboard(activeItem?.content || '')
      notify({ titleKey: 'projects.answer.copied', messageKey: 'projects.answer.clipboard', variant: 'success', ttl: 2500 })
    } catch (e) {
      notify({ titleKey: 'projects.answer.copyFailed', error: e, variant: 'error', ttl: 6000 })
    }
  }, [activeItem])

  const downloadActive = useCallback(() => {
    try {
      downloadTextFile(activeItem?.content || '', basename(activeItem?.path) || 'artifact.txt')
    } catch (e) {
      notify({ titleKey: 'projectsUi.shared.downloadFailed', error: e, variant: 'error', ttl: 6000 })
    }
  }, [activeItem])

  if (!items.length) {
    return (
      <div className="bg-canvas rounded-lg border border-hairline p-4 text-graphite">
        {t('projectsUi.outputDisplay.noArtifactsToPreview')}
      </div>
    )
  }

  return (
    <div className="bg-canvas rounded-lg border border-hairline overflow-hidden">
      {/* Header: summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-3 py-2 text-xs text-ash">
        <div>
          {t('projectsUi.shared.fileCount', { count: items.length })}
          {data?.execution_result && (
            <span className="ml-2 text-ash">{t('projectsUi.outputDisplay.executionResultCaptured')}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={copyActive} size="sm" variant="secondary">
            <Clipboard aria-hidden="true" />{t('projects.answer.copy')}
          </Button>
          <Button onClick={downloadActive} size="sm">
            <Download aria-hidden="true" />{t('projectsUi.filePreview.download')}
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="px-2 pt-2 overflow-x-auto border-b border-hairline">
        <div className="flex gap-1 min-w-max">
          {items.map(it => (
            <button
              key={it.key}
              onClick={() => setActive(it.key)}
              className={`px-3 py-1.5 text-xs rounded-t-md border-b-2 transition-colors ${
                active === it.key
                  ? 'text-ink border-ink bg-paper'
                  : 'text-ash border-transparent hover:text-ink hover:bg-mist-soft'
              }`}
              title={maskBrand(it.path)}
            >
              {maskBrand(basename(it.path))}
            </button>
          ))}
        </div>
      </div>

      {/* Path label */}
      <div className="px-3 py-1 text-xs text-ash border-b border-hairline font-mono truncate">
        {maskBrand(activeItem?.path)}
      </div>

      {/* Monaco Editor */}
      <div className="h-[460px]">
        <Editor
          language={monacoLanguage(activeItem?.path)}
          value={maskBrand(activeItem?.content || '')}
          options={{
            readOnly: true,
            wordWrap: 'on',
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            fontSize: 13,
            renderWhitespace: 'selection',
          }}
        />
      </div>
    </div>
  )
}
