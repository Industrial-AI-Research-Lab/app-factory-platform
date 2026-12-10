import { writes } from './organizations.backend.js'
import { waitFor } from './tenant-llm.checks.js'

const dialog = () => document.querySelector('[role="dialog"]')
const save = () => dialog()?.querySelector('button[type="submit"]')
const frame = () => dialog()?.querySelector('iframe')
const monaco = () => frame()?.contentWindow.monaco
const editor = () => monaco()?.editor.getEditors()[0]
const schemaError = () => {
  const model = editor()?.getModel()
  return model && monaco().editor.getModelMarkers({ resource: model.uri })
    .some(marker => marker.severity === monaco().MarkerSeverity.Error)
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function edit(value) {
  const current = editor()
  const text = JSON.stringify({ compact_at_percent_full: value })
  current.pushUndoStop()
  current.executeEdits('keyboard', [{ range: current.getModel().getFullModelRange(), text }])
  current.pushUndoStop()
}

async function switchLocale(language, locale) {
  Object.defineProperty(navigator, 'languages', { configurable: true, value: [language] })
  window.dispatchEvent(new Event('languagechange'))
  await waitFor(() => frame()?.getAttribute('aria-busy') === 'false' &&
    new URL(frame().src).searchParams.get('locale') === locale && editor()?.getModel(),
  `Plugin validation: Monaco did not open in ${locale}`)
}

export async function checkPluginValidationAcrossLocales() {
  const tenant = await waitFor(() => document.querySelector('[data-tenant-id="acme"]'))
  tenant.click()
  const advanced = await waitFor(() => dialog()?.querySelector('details > summary'))
  advanced.click()
  await waitFor(() => editor()?.getModel(), 'Plugin validation: config editor did not open')

  edit('invalid')
  await waitFor(() => schemaError() && save()?.disabled, 'Plugin validation: invalid config did not block Save')
  edit(81)
  await waitFor(() => !schemaError() && save()?.disabled === false, 'Plugin validation: correction in the same editor did not enable Save')

  edit('still invalid')
  await waitFor(() => schemaError() && save()?.disabled, 'Plugin validation: the new error did not block Save')
  await switchLocale('zh-CN', 'zh-Hans')
  await waitFor(() => {
    assert(save()?.disabled, 'Plugin validation: Save unlocked while the replacement editor checked invalid JSON')
    return schemaError()
  }, 'Plugin validation: the replacement editor did not validate the invalid draft')

  edit(82)
  assert(schemaError(), 'Plugin validation: the old error cleared before the language switch')
  await switchLocale('en-US', 'en')
  assert(JSON.parse(editor().getValue()).compact_at_percent_full === 82, 'Plugin validation: the correction was lost on the switch to English')
  await waitFor(() => !schemaError() && save()?.disabled === false, 'Plugin validation: the corrected draft stayed blocked after switching to English')

  edit('invalid again')
  await waitFor(() => schemaError() && save()?.disabled, 'Plugin validation: invalid config in English did not block Save')
  edit(83)
  assert(schemaError(), 'Plugin validation: the English error cleared before the language switch')
  await switchLocale('ru-RU', 'ru')
  await waitFor(() => !schemaError() && save()?.disabled === false, 'Plugin validation: the corrected draft stayed blocked after switching from English')
  save().click()
  await waitFor(() => writes.some(write => write.path === '/api/tenants/acme/settings' &&
    write.body?.plugins?.context_compaction?.compact_at_percent_full === 83), 'Plugin validation: the corrected config was not submitted')
}
