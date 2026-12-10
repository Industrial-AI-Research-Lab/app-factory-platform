import { useTranslation } from '../localization/useTranslation'
import { useErrorMessage } from '../localization/useErrorMessage'
import { useCallback, useEffect, useRef, useState } from 'react'
import Editor from '../localization/LocalizedCodeEditor'
import { Clipboard, Download, FileText, X } from 'lucide-react'
import Button from './ui/Button'

import { openPresignedDownload, presignedDownloadUrl } from '../utils_api'
import { notify } from '../utils_notify'
import { basename, fetchPreviewText, monacoLanguage, previewKind, toDisplayText } from '../utils/filePreview'
import { maskBrand } from '../utils/brand'
import { downloadTextFile, copyTextToClipboard } from '../utils/exportBytes'

/**
 * Read-only viewer: Monaco for text and Office extracts, img for pictures.
 * PDF stays download-only (S3 objects are stored with Content-Disposition: attachment).
 *
 * Pass `content` for bytes already in the page payload (generated artifacts),
 * or `previewUrl` / `downloadUrl` to load them through the API.
 */
export default function FilePreview({ filename, path, content, previewUrl, downloadUrl, onClose }) {
  const t = useTranslation()
  const errorMessage = useErrorMessage()
  const label = basename(path || filename) || 'file'
  const kind = content != null ? 'text' : previewKind(filename || path)
  const [state, setState] = useState({ status: 'loading' })
  const closeRef = useRef(null)

  useEffect(() => {
    let alive = true
    const fail = (err) => {
      if (!alive) return
      setState({ status: 'error', error: err })
      notify({ titleKey: 'projectsUi.preview.failed', variant: 'error', ttl: 6000 })
    }

    if (content != null) {
      setState({ status: 'ready', text: toDisplayText(content) })
      return undefined
    }
    setState({ status: 'loading' })
    if (kind === 'text' || kind === 'office') {
      fetchPreviewText(previewUrl)
        .then((data) => alive && setState({ status: 'ready', ...data }))
        .catch(fail)
    } else if (kind === 'image') {
      presignedDownloadUrl(downloadUrl)
        .then((url) => alive && setState({ status: 'ready', imageUrl: url }))
        .catch(fail)
    } else {
      setState({ status: 'ready' })
    }
    return () => {
      alive = false
    }
  }, [content, kind, previewUrl, downloadUrl])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    closeRef.current?.focus()
  }, [])

  const copy = useCallback(async () => {
    try {
      // Raw bytes — see exportBytes.js.
      await copyTextToClipboard(state.text || '')
      notify({ titleKey: 'projects.answer.copied', messageKey: 'projectsUi.preview.copySuccess', messageParams: { filename: label }, variant: 'success', ttl: 2500 })
    } catch (e) {
      notify({ titleKey: 'projects.answer.copyFailed', error: e, variant: 'error', ttl: 6000 })
    }
  }, [state.text, label])

  const download = useCallback(async () => {
    try {
      if (downloadUrl) {
        await openPresignedDownload(downloadUrl)
        return
      }
      downloadTextFile(state.text || '', label)
    } catch (e) {
      notify({ titleKey: 'projectsUi.shared.downloadFailed', error: e, variant: 'error', ttl: 6000 })
    }
  }, [downloadUrl, state.text, label])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/20 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('projectsUi.preview.label', { filename: maskBrand(label) })}
        className="w-full max-w-4xl bg-paper border border-hairline rounded-lg overflow-hidden shadow-2xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-3 py-2">
          <div className="min-w-0 flex items-center gap-2">
            <FileText className="w-4 h-4 text-ash flex-shrink-0" />
            <span className="text-sm text-ink font-mono truncate" title={maskBrand(path || filename)}>
              {maskBrand(label)}
            </span>
            <span className="text-xs text-ash flex-shrink-0">{t('projectsUi.filePreview.readOnly')}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(kind === 'text' || kind === 'office') && state.status === 'ready' && (
              <Button onClick={copy} size="sm" variant="secondary">
                <Clipboard aria-hidden="true" />{t('projects.answer.copy')}
              </Button>
            )}
            <Button onClick={download} size="sm">
              <Download aria-hidden="true" />{t('projectsUi.filePreview.download')}
            </Button>
            <Button ref={closeRef} onClick={onClose} size="sm" variant="secondary" aria-label={t('projectsUi.filePreview.closePreview')}>
              <X aria-hidden="true" />{t('projectsUi.shared.close')}
            </Button>
          </div>
        </div>

        {state.extracted && (
          <div className="px-3 py-1.5 text-xs text-graphite bg-paper border-b border-hairline">
            {t('projectsUi.filePreview.plainTextExtractFromWordExcelLayoutChartsAndFormatting')}
          </div>
        )}
        {state.truncated && (
          <div className="px-3 py-1.5 text-xs text-warning bg-warning-soft border-b border-warning-line">
            {t('projectsUi.filePreview.showingTheFirst1MbOnlyDownloadTheFileFor')}
          </div>
        )}

        {state.status === 'loading' && <div className="px-3 py-10 text-sm text-ash text-center">{t('projectsUi.filePreview.loadingPreview')}</div>}

        {state.status === 'error' && (
          <div className="px-3 py-8 text-center">
            <p className="text-sm text-danger">{errorMessage(state.error, 'projectsUi.preview.failed')}</p>
            <p className="text-xs text-ash mt-1">{t('projectsUi.filePreview.youCanStillDownloadTheFile')}</p>
          </div>
        )}

        {state.status === 'ready' && (kind === 'text' || kind === 'office') && (
          <div className="h-[60vh]">
            <Editor
              language={kind === 'office' ? 'plaintext' : monacoLanguage(path || filename)}
              onEscape={onClose}
              value={maskBrand(state.text || '')}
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
        )}

        {state.status === 'ready' && kind === 'image' && (
          <div className="max-h-[60vh] overflow-auto bg-mist-soft flex items-center justify-center p-4">
            <img src={state.imageUrl} alt={maskBrand(label)} className="max-w-full" />
          </div>
        )}

        {state.status === 'ready' && (kind === 'pdf' || kind === 'unknown') && (
          <div className="px-4 py-8 text-center">
            <p className="text-sm text-graphite">{t(kind === 'pdf' ? 'projectsUi.preview.pdf' : 'projectsUi.preview.unknown')}</p>
          </div>
        )}
      </div>
    </div>
  )
}
