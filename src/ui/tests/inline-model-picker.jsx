import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import InlineModelPicker from '../src/components/InlineModelPicker'
import AgentModelParameters from '../src/components/AgentModelParameters'
import PreferenceControls from '../src/components/PreferenceControls'
import { AuthProvider } from '../src/hooks/useAuth.jsx'
import { PreferencesProvider } from '../src/preferences/PreferencesProvider.jsx'
import '../src/index.css'

const draft = [
  { id: 'anthropic/opus', name: 'Claude Opus 4.6', provider: 'Anthropic', is_reasoning: true, input_price: 15, output_price: 75 },
  { id: 'anthropic/sonnet', name: 'Claude Sonnet 4.5', provider: 'Anthropic', is_reasoning: false, input_price: 3, output_price: 15 },
  { id: 'deepseek/r1', name: 'DeepSeek R1', provider: 'DeepSeek', is_reasoning: true, input_price: 0.55, output_price: 2.19 },
  { id: 'google/flash', name: 'Gemini 2.0 Flash', provider: 'Google', is_reasoning: true, is_free: true, input_price: 0, output_price: 0 },
  { id: 'unknown', name: 'Модель без сведений', provider: 'Google', is_reasoning: null, input_price: null, output_price: null },
  ...Array.from({ length: 50 }, (_, index) => ({ id: `extra-${index}`, name: `Дополнительная ${index}`, provider: 'Other', is_reasoning: null, input_price: 1, output_price: 2 })),
]
let requests = 0
const modelConfigFailure = new URLSearchParams(location.search).has('configError')
window.fetch = async (input) => {
  if (modelConfigFailure && new URL(input, location.origin).pathname.includes('/settings/model-config/')) {
    return Response.json({ detail: { code: 'model_config_unavailable', message: 'AppFactory model gateway is offline' } }, { status: 503 })
  }
  requests++
  throw new Error('Preview must not fetch persisted catalog')
}
export function Harness() {
  const [value, setValue] = useState('anthropic/sonnet')
  const [models, setModels] = useState(draft)
  return <main className="mx-auto max-w-2xl space-y-4 p-4">
    <PreferenceControls />
    <InlineModelPicker value={value} onChange={setValue} tenantId="tenant-preview" previewModels={models} />
    <button type="button" onClick={() => setModels([])}>Пустой черновик</button>
    <output id="selection">{value}</output>
  </main>
}
window.localStorage.setItem('appfactory:guest-preferences:locale', 'ru')
createRoot(document.getElementById('root')).render(<AuthProvider><PreferencesProvider>
  {modelConfigFailure ? <AgentModelParameters agent={{ model: 'test/model' }} onChange={() => {}} /> : <Harness />}
</PreferencesProvider></AuthProvider>)
const result = document.getElementById('result')
const wait = () => new Promise(resolve => setTimeout(resolve, 35))
const byText = text => [...document.querySelectorAll('button')].find(button => button.textContent.includes(text))
const cards = () => [...document.querySelectorAll('button[aria-pressed]')]
function assert(value, message) { if (!value) throw new Error(message) }
async function until(predicate) {
  for (let attempt = 0; attempt < 100; attempt++) { if (predicate()) return; await wait() }
  throw new Error('Timed out')
}
function change(label, value) {
  const field = [...document.querySelectorAll('label')].find(element => element.textContent === label)
  const control = document.getElementById(field.htmlFor)
  const prototype = control.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(prototype, 'value').set.call(control, value)
  control.dispatchEvent(new Event(control.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
}
async function runChecks() {
try {
  if (modelConfigFailure) {
    const error = () => document.querySelector('[role="alert"]')
    await until(() => error()?.textContent.includes('Не удалось загрузить настройки модели.'))
    const details = error().querySelector('details')
    assert(details && !details.open, 'Technical error detail should start collapsed')
    details.querySelector('summary').click()
    assert(details.textContent.includes('AppFactory model gateway is offline'), 'Technical detail lost its masked product name')
    result.textContent = 'PASS: localized model settings error and preserved technical details'
    return
  }
  await until(() => cards().length === 50)
  if (!new URLSearchParams(location.search).has('show')) {
    const unknownCard = cards().find(card => card.textContent.includes('Модель без сведений'))
    assert(unknownCard.textContent.includes('Контекст: неизвестно'), 'Unknown context is not shown')
    assert(unknownCard.textContent.includes('Режим размышления: неизвестно'), 'Unknown reasoning is not shown')
    assert(document.body.textContent.includes('Модель не поддерживает режим размышления'), 'Explicit false note missing')
    cards().find(card => card.textContent.includes('Модель без сведений')).click()
    await wait()
    assert(!document.body.textContent.includes('Модель не поддерживает режим размышления'), 'Unknown reasoning treated as false')
    byText('Фильтры и сортировка').click()
    await wait()
    change('Режим размышления', 'false')
    await until(() => cards().length === 1)
    assert(cards()[0].textContent.includes('Claude Sonnet'), 'False capability filter includes unknown')
    byText('Сбросить фильтры').click()
    await wait()
    change('Провайдер', 'Google')
    change('Стоимость', 'true')
    change('Макс. цена выхода, USD /1М', '0')
    await until(() => cards().length === 1)
    assert(cards()[0].textContent.includes('Gemini'), 'Free zero price boundary failed')
    byText('Сбросить фильтры').click()
    await wait()
    change('Сортировка', 'output_price')
    change('Порядок', 'desc')
    await wait()
    assert(cards()[0].textContent.includes('Claude Opus'), 'Descending price sort failed')
    const list = document.querySelector('[aria-label="Модели организации"]')
    assert(list, 'Model list is missing')
    list.scrollTop = list.scrollHeight
    await until(() => cards().length === 55)
    assert(cards().at(-1).textContent.includes('Модель без сведений'), 'Unknown prices must remain last')
    byText('Пустой черновик').click()
    await until(() => document.body.textContent.includes('Модели не найдены'))
    document.querySelector('button[aria-label="Язык: Русский"]').focus()
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    const chineseOption = () => document.querySelector('[role="menuitemradio"] [lang="zh-Hans"]')?.closest('[role="menuitemradio"]')
    await until(chineseOption)
    chineseOption().click()
    await until(() => document.documentElement.lang === 'zh-Hans')
    await until(() => document.querySelector('input[aria-label="搜索模型"]'))
    assert(document.body.textContent.includes('未找到模型'), 'The open model picker did not update its empty state')
    assert(document.querySelector('#selection').textContent === 'unknown', 'Changing language altered the model identifier')
    assert(requests === 0, 'Preview fetched persisted models')
    result.textContent = 'PASS'
  } else {
    result.textContent = 'Предварительный просмотр'
  }
} catch (error) {
  result.textContent = `FAIL: ${error.message}`
  throw error
}

}
runChecks()
