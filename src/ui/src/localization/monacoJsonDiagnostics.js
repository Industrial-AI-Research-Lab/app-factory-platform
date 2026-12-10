import DiagnosticsWorker from './monacoJsonDiagnostics.worker.js?worker'

function toMarker(diagnostic, severities) {
  const { range, severity, message, code, source } = diagnostic
  return {
    startLineNumber: range.start.line + 1,
    startColumn: range.start.character + 1,
    endLineNumber: range.end.line + 1,
    endColumn: range.end.character + 1,
    severity: severities[severity] ?? severities[3],
    message,
    code: code == null ? undefined : String(code),
    source,
  }
}

function watchJsonModel(monaco, model, defaults, locale, onValidate) {
  const { Error, Warning, Info, Hint } = monaco.MarkerSeverity
  const severities = { 1: Error, 2: Warning, 3: Info, 4: Hint }
  const worker = new DiagnosticsWorker({ name: locale })
  let requestId = 0
  let timer

  const schedule = () => {
    clearTimeout(timer)
    const id = ++requestId
    timer = setTimeout(() => {
      worker.postMessage({ id, uri: model.uri.toString(), version: model.getVersionId(), text: model.getValue() })
    }, 500)
  }
  const configure = () => {
    worker.postMessage({ options: defaults.diagnosticsOptions })
    schedule()
  }
  worker.onmessage = ({ data }) => {
    if (data.id !== requestId || model.isDisposed()) return
    if (data.error) {
      console.error('Could not validate JSON', data.error)
      return
    }
    monaco.editor.setModelMarkers(model, 'json', data.diagnostics.map(diagnostic => toMarker(diagnostic, severities)))
    onValidate(monaco.editor.getModelMarkers({ resource: model.uri }))
  }
  worker.onerror = error => console.error('Could not load JSON diagnostics', error)

  const contentSubscription = model.onDidChangeContent(schedule)
  const settingsSubscription = defaults.onDidChange(configure)
  configure()
  return () => {
    requestId++
    clearTimeout(timer)
    worker.terminate()
    contentSubscription.dispose()
    settingsSubscription.dispose()
    if (!model.isDisposed()) monaco.editor.setModelMarkers(model, 'json', [])
  }
}

export function installJsonDiagnostics(monaco, locale) {
  const defaults = monaco.languages.json.jsonDefaults
  // The bundled JSON validator has no API for supplying its language resources.
  defaults.setModeConfiguration({ ...defaults.modeConfiguration, diagnostics: false })
  return (model, onValidate) => {
    let stop
    const observe = () => {
      stop?.()
      stop = model.getLanguageId() === 'json' ? watchJsonModel(monaco, model, defaults, locale, onValidate) : undefined
    }
    const languageSubscription = model.onDidChangeLanguage(observe)
    observe()
    return {
      dispose() {
        languageSubscription.dispose()
        stop?.()
      },
    }
  }
}
