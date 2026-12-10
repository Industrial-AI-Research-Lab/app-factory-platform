export async function captureEditHistory(editor) {
  const model = editor.getModel()
  const view = editor.saveViewState()
  const text = model.getValue()
  let offset = 0
  let changes
  const subscription = model.onDidChangeContent(event => changes?.push(event.changes))

  try {
    while (!model.isDisposed() && model.canUndo()) {
      await model.undo()
      offset--
    }
    if (model.isDisposed()) return null

    const initialText = model.getValue()
    const initialEol = model.getEOL()
    const index = -offset
    const edits = []
    while (!model.isDisposed() && model.canRedo()) {
      const before = editor.getSelections()
      const previousEol = model.getEOL()
      changes = []
      await model.redo()
      offset++
      if (model.isDisposed()) return null
      const eol = model.getEOL()
      const replacement = eol === previousEol ? null : { eol, text: model.getValue() }
      edits.push({ changes, replacement, before, after: editor.getSelections() })
    }
    return { text, initialText, initialEol, edits, index }
  } finally {
    subscription.dispose()
    while (offset > 0 && !model.isDisposed() && model.canUndo()) {
      await model.undo()
      offset--
    }
    while (offset < 0 && !model.isDisposed() && model.canRedo()) {
      await model.redo()
      offset++
    }
    if (view && !model.isDisposed()) editor.restoreViewState(view)
  }
}

function liftSelections(monaco, selections) {
  return selections?.map(selection => monaco.Selection.liftSelection(selection)) ?? null
}

export async function restoreEditHistory(monaco, model, history) {
  const eol = value => value === '\r\n' ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF
  model.setEOL(eol(history.initialEol))
  for (const { changes, replacement, before, after } of history.edits) {
    // Monaco emits a synthetic full-buffer change when line endings change.
    const batches = replacement ? [[{ range: model.getFullModelRange(), text: replacement.text }]] : changes
    for (const batch of batches) {
      if (batch.length) {
        model.pushEditOperations(
          liftSelections(monaco, before),
          batch.map(({ range, text }) => ({ range, text })),
          () => liftSelections(monaco, after),
        )
      }
    }
    if (replacement) model.pushEOL(eol(replacement.eol))
    model.pushStackElement()
  }
  for (let index = history.edits.length; index > history.index; index--) {
    await model.undo()
  }
}
