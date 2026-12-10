import { contrastRatio } from '../src/theme/contrast.js'

const editorReady = (editor, editorFrame, locale) => (
  editorFrame()?.getAttribute('aria-busy') === 'false' &&
  new URL(editorFrame().src).searchParams.get('locale') === locale &&
  editor()?.getModel()
)

export async function checkEditorLanguage({ editor, editorFrame, waitFor, assert, setBrowserLocale, setAppearance }) {
  await waitFor(() => editorReady(editor, editorFrame, 'en'), 'Locale: the JSON editor did not open')
  const initial = editor().getValue()
  const uri = editor().getModel().uri.toString()
  const typeAtEnd = (...chunks) => {
    const model = editor().getModel()
    editor().setPosition(model.getPositionAt(model.getValueLength()))
    editor().pushUndoStop()
    for (const text of chunks) editor().trigger('keyboard', 'type', { text })
    editor().pushUndoStop()
  }
  typeAtEnd('in', 'valid')
  const first = editor().getValue()
  typeAtEnd('JSON')
  const second = editor().getValue()
  assert(first !== initial && second !== first, 'Locale: the test did not create two edits')
  editor().trigger('keyboard', 'undo')
  await waitFor(() => editor().getValue() === first, 'Locale: the original editor could not undo')
  editor().setPosition({ lineNumber: 2, column: 2 })
  for (const [language, locale, find] of [['ru-RU', 'ru', 'Найти'], ['zh-CN', 'zh-Hans', '查找'], ['en-US', 'en', 'Find']]) {
    await setBrowserLocale(language, locale)
    await waitFor(() => editorReady(editor, editorFrame, locale), `Locale: Monaco did not open in ${locale}`)
    editor().trigger('keyboard', 'actions.find', null)
    const searchBoxes = () => [...editorFrame().contentDocument.querySelectorAll('.find-widget input, .find-widget textarea')]
    await waitFor(() => searchBoxes().some(input => input.placeholder === find), `Locale: Monaco Find did not switch to ${locale}`)
    const frame = editorFrame()
    const model = editor().getModel()
    const editorPosition = editor().getPosition().toString()
    const widget = frame.contentDocument.querySelector('.find-widget')
    for (const appearance of ['dark', 'warm', 'light']) {
      await setAppearance(appearance)
      assert(editorFrame() === frame && editor().getModel() === model, `Appearance: changing to ${appearance} rebuilt Monaco in ${locale}`)
      assert(frame.contentWindow.getComputedStyle(frame.contentDocument.documentElement).colorScheme === 'dark', `Appearance: the editor's own color scheme was lost in ${locale}/${appearance}`)
      assert(frame.contentWindow.getComputedStyle(widget).backgroundColor === 'rgb(25, 31, 49)', `Appearance: Find did not use the dark widget surface in ${locale}/${appearance}`)
      assert(widget.classList.contains('visible'), `Appearance: changing to ${appearance} closed Find in ${locale}`)
      assert(model.getValue() === first && editor().getPosition().toString() === editorPosition, `Appearance: changing to ${appearance} lost the draft or cursor in ${locale}`)
    }
    assert(editor().getValue() === first, `Locale: Monaco changed the draft in ${locale}`)
    assert(editor().getPosition().lineNumber === 2, `Locale: Monaco lost the cursor in ${locale}`)
    assert(editor().getModel().uri.toString() === uri, `Locale: Monaco changed the document path in ${locale}`)
    editor().focus()
    editor().trigger('keyboard', 'undo')
    await waitFor(() => editor().getValue() === initial, `Locale: Monaco lost grouped Undo in ${locale}`)
    editor().trigger('keyboard', 'redo')
    await waitFor(() => editor().getValue() === first, `Locale: Monaco could not redo the first edit in ${locale}`)
    editor().trigger('keyboard', 'redo')
    await waitFor(() => editor().getValue() === second, `Locale: Monaco lost the pending Redo in ${locale}`)
    editor().trigger('keyboard', 'undo')
    await waitFor(() => editor().getValue() === first, `Locale: Monaco could not undo the second edit in ${locale}`)
    editor().setPosition({ lineNumber: 2, column: 2 })
  }
}

export async function checkEditorLineEndings({ editor, editorFrame, waitFor, assert, setBrowserLocale }) {
  const model = editor().getModel()
  const initial = model.getLinesContent().join('\r\n')
  model.setValue(initial)
  editor().focus()
  editor().setPosition(model.getPositionAt(model.getValueLength()))
  editor().trigger('keyboard', 'paste', { text: '\n\n' })
  editor().pushUndoStop()
  const edited = model.getValue()
  assert(edited !== initial && model.getEOL() === '\r\n', 'Locale: the test did not paste into a CRLF document')
  editor().trigger('keyboard', 'undo')
  await waitFor(() => model.getValue() === initial, 'Locale: the original editor could not undo the paste')
  editor().trigger('keyboard', 'redo')
  await waitFor(() => model.getValue() === edited, 'Locale: the original editor could not redo the paste')
  await setBrowserLocale('ru-RU', 'ru')
  await waitFor(() => editorReady(editor, editorFrame, 'ru'), 'Locale: Monaco did not reopen after Paste')
  assert(editor().getValue() === edited, 'Locale: Monaco changed the line endings in the draft')
  const newModel = editor().getModel()
  await newModel.undo()
  assert(newModel.getValue() === initial, 'Locale: Undo did not restore the draft before the paste')
  await newModel.redo()
  assert(newModel.getValue() === edited && newModel.getEOL() === '\r\n', 'Locale: Redo did not restore the pasted text and line endings')
  assert(!newModel.canRedo(), 'Locale: Redo exposed an older branch after the paste')
  await setBrowserLocale('en-US', 'en')
  await waitFor(() => editorReady(editor, editorFrame, 'en'), 'Locale: Monaco did not reopen after Redo')
}

function markerShape({ severity, startLineNumber, startColumn, endLineNumber, endColumn }) {
  return [severity, startLineNumber, startColumn, endLineNumber, endColumn].join(':')
}

export async function checkJsonDiagnostics({ editor, editorFrame, waitFor, assert, setBrowserLocale }) {
  const cases = [
    { json: '{ "nodes": [] "edges": [] }', en: /comma/i, ru: /запят/iu, 'zh-Hans': /逗号/u },
    { json: '{ "nodes": 42, "edges": [] }', en: /array/i, ru: /тип/iu, 'zh-Hans': /类型/u },
  ]
  const draft = editor().getValue()
  const markers = () => editorFrame().contentWindow.monaco.editor.getModelMarkers({ resource: editor().getModel().uri })
  for (const [language, locale] of [['en-US', 'en'], ['ru-RU', 'ru'], ['zh-CN', 'zh-Hans']]) {
    await setBrowserLocale(language, locale)
    await waitFor(() => editorReady(editor, editorFrame, locale), `Diagnostics: Monaco did not open in ${locale}`)
    for (const sample of cases) {
      editor().getModel().setValue(sample.json)
      const find = () => markers().find(marker => sample[locale].test(marker.message))
      await waitFor(find, `Diagnostics: Monaco did not translate ${sample.json} in ${locale}`)
      const shape = markerShape(find())
      if (locale === 'en') sample.shape = shape
      assert(shape === sample.shape, `Diagnostics: ${locale} changed the marker severity or range`)
    }
  }
  editor().getModel().setValue(draft)
  await setBrowserLocale('en-US', 'en')
}

export async function checkCompletionDetailContrast({ editor, editorFrame, waitFor, assert, setAppearance }) {
  await waitFor(() => editorReady(editor, editorFrame, 'en'), 'Completion: the JSON editor did not open')
  const instance = editor()
  const model = instance.getModel()
  const draft = model.getValue()
  const json = '{"nodes": }'
  const column = json.indexOf('}') + 1
  const hex = channels => '#' + channels.map(channel => Math.round(channel).toString(16).padStart(2, '0')).join('')
  const channels = color => color.match(/\d+/g).slice(0, 3).map(Number)
  const { contentDocument, contentWindow } = editorFrame()
  const detailLabel = () => contentDocument.querySelector('.suggest-widget.visible .monaco-list-row.focused .details-label')

  try {
    model.setValue(json)
    const getWorker = await contentWindow.monaco.languages.json.getWorker()
    const worker = await getWorker(model.uri)
    const completions = await worker.doComplete(model.uri.toString(), { line: 0, character: column - 1 })
    assert(completions.items.some(item => item.detail === 'New array'), 'Completion: the workflow schema did not supply an array suggestion')
    for (const appearance of ['light', 'warm', 'dark']) {
      await setAppearance(appearance)
      instance.focus()
      instance.setPosition({ lineNumber: 1, column })
      instance.trigger('keyboard', 'editor.action.triggerSuggest', null)
      await waitFor(() => detailLabel()?.textContent === 'New array', 'Completion: the selected array detail did not appear')
      const detail = detailLabel()
      const { color, opacity } = contentWindow.getComputedStyle(detail)
      const row = detail.closest('.monaco-list-row')
      const background = channels(contentWindow.getComputedStyle(row).backgroundColor)
      const rendered = channels(color).map((channel, index) => background[index] + (channel - background[index]) * Number(opacity))
      const ratio = contrastRatio(hex(rendered), hex(background))
      assert(ratio >= 4.5, `Completion: selected detail contrast is ${ratio.toFixed(2)}:1 in ${appearance}, below 4.5:1`)
      instance.trigger('keyboard', 'hideSuggestWidget', null)
    }
  } finally {
    model.setValue(draft)
    await setAppearance('light')
  }
}
