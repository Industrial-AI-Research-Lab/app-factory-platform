import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { usePreferences } from '../preferences/PreferencesProvider'
import { CODE_EDITOR_THEME } from '../theme/codeEditorTheme'
import { captureEditHistory, restoreEditHistory } from './monacoEditHistory'
import { useTranslation } from './useTranslation'

export default function LocalizedCodeEditor(props) {
  const { height = '100%', path, value, defaultValue, options, language } = props
  const { resolvedLocale } = usePreferences()
  const t = useTranslation()
  const latest = useRef(props)
  latest.current = props
  const frame = useRef(null)
  const runtime = useRef(null)
  const draft = useRef(null)
  if (!draft.current || draft.current.path !== path) {
    draft.current = { path, text: value ?? defaultValue ?? '', view: null, history: null }
  }
  const targetKey = `${resolvedLocale}:${path ?? ''}`
  const [activeFrame, setActiveFrame] = useState({ key: targetKey, locale: resolvedLocale })
  const [frameState, setFrameState] = useState({ key: targetKey, status: 'loading' })
  const status = activeFrame.key === targetKey && frameState.key === targetKey ? frameState.status : 'loading'

  const attach = useCallback(node => {
    if (runtime.current) {
      runtime.current.dispose()
      runtime.current = null
    }
    frame.current = node
  }, [])

  useLayoutEffect(() => {
    if (activeFrame.key === targetKey) return
    const current = runtime.current
    const snapshot = draft.current
    const activate = () => {
      setFrameState({ key: targetKey, status: 'loading' })
      setActiveFrame({ key: targetKey, locale: resolvedLocale })
    }
    if (current?.snapshot !== snapshot || !(current.model.canUndo() || current.model.canRedo())) {
      activate()
      return
    }

    let cancelled = false
    current.captureHistory().then(history => {
      if (cancelled) return
      snapshot.history = history
      activate()
    })
    return () => { cancelled = true }
  }, [activeFrame.key, resolvedLocale, targetKey])

  const initialize = async event => {
    const element = event.currentTarget
    const window = element.contentWindow
    try {
      const { monaco, observeJsonDiagnostics } = await window.monacoReady
      if (frame.current !== element) return
      const { value, language, options, path, beforeMount, onMount } = latest.current
      const snapshot = draft.current
      beforeMount?.(monaco)
      const text = value ?? snapshot.text
      const history = snapshot.history?.text === text ? snapshot.history : null
      const model = monaco.editor.createModel(history?.initialText ?? text, language, path ? monaco.Uri.parse(path) : undefined)
      if (history) {
        try {
          await restoreEditHistory(monaco, model, history)
          if (model.getValue() !== text) throw new Error('Replayed edits did not restore the draft')
        } catch (error) {
          console.error('Could not restore Monaco edit history', error)
          model.setValue(text)
        }
      }
      if (frame.current !== element) {
        model.dispose()
        return
      }
      snapshot.history = null
      const editorRoot = element.contentDocument.getElementById('editor')
      const editor = monaco.editor.create(editorRoot, { automaticLayout: true, ...options, model, theme: CODE_EDITOR_THEME })
      if (snapshot.view) editor.restoreViewState(snapshot.view)
      let syncing = false
      let capturing = null
      const saveView = () => {
        if (!syncing) snapshot.view = editor.saveViewState()
      }
      const handleKeyDown = event => {
        if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) latest.current.onEscape?.()
      }
      window.addEventListener('keydown', handleKeyDown)
      const subscriptions = [
        editor.onDidChangeModelContent(change => {
          if (syncing) return
          snapshot.text = model.getValue()
          latest.current.onChange?.(snapshot.text, change)
        }),
        editor.onDidChangeCursorSelection(saveView),
        editor.onDidScrollChange(saveView),
        observeJsonDiagnostics(model, markers => {
          if (!syncing && frame.current === element && draft.current === snapshot) {
            latest.current.onValidate?.(markers)
          }
        }),
      ]
      runtime.current = {
        editor, model, monaco, snapshot,
        captureHistory() {
          if (capturing) return capturing
          saveView()
          syncing = true
          editor.updateOptions({ readOnly: true })
          capturing = captureEditHistory(editor).catch(error => {
            console.error('Could not preserve Monaco edit history', error)
            return null
          }).finally(() => {
            capturing = null
            syncing = false
            if (!model.isDisposed()) editor.updateOptions({ readOnly: latest.current.options?.readOnly ?? false })
          })
          return capturing
        },
        updateValue(text) {
          if (capturing) return
          syncing = true
          try {
            model.setValue(text)
            snapshot.text = text
          } finally {
            syncing = false
          }
        },
        dispose() {
          window.removeEventListener('keydown', handleKeyDown)
          subscriptions.forEach(subscription => subscription.dispose())
          editor.dispose()
          model.dispose()
        },
      }
      onMount?.(editor, monaco)
      setFrameState({ key: activeFrame.key, status: 'ready' })
    } catch (error) {
      if (frame.current !== element) return
      console.error('Could not load Monaco', error)
      setFrameState({ key: activeFrame.key, status: 'failed' })
    }
  }

  useLayoutEffect(() => {
    const current = runtime.current
    if (!current || current.snapshot !== draft.current) return
    const { editor, model, monaco } = current
    if (options) editor.updateOptions(options)
    if (language && model.getLanguageId() !== language) monaco.editor.setModelLanguage(model, language)
    if (value != null && value !== model.getValue()) current.updateValue(value)
  }, [language, options, value])

  return (
    <div className="relative w-full bg-code-ground" style={{ height }}>
      <iframe
        key={activeFrame.key}
        ref={attach}
        title={t('workflowUi.editor.codeEditor')}
        aria-busy={status === 'loading'}
        className="block h-full w-full border-0 [color-scheme:dark]"
        src={`${import.meta.env.BASE_URL}monaco.html?locale=${encodeURIComponent(activeFrame.locale)}`}
        onLoad={initialize}
      />
      {status === 'loading' && (
        <p role="status" className="absolute inset-0 p-3 bg-code-ground text-code-fg">{t('workflowUi.editor.loadingEditor')}</p>
      )}
      {status === 'failed' && (
        <p role="alert" className="absolute inset-0 p-3 bg-danger-soft text-danger">{t('workflowUi.editor.editorLoadFailed')}</p>
      )}
    </div>
  )
}
