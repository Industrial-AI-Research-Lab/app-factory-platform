import { createRoot } from 'react-dom/client'
import Settings from '../src/pages/Settings'
import { ModelPickerResults } from '../src/components/ModelPickerResults'
import '../src/index.css'

const unknown = {
  id: 'Duck litellm/acme/plain-model', name: 'Local model', provider: 'Duck litellm',
  is_reasoning: null, reasoning: null, capabilities: { tool_calling: true, reasoning: null },
  context_length: null, input_price: 0, output_price: null,
}
const known = { ...unknown, id: 'openrouter/acme/plain-model', name: 'Paid model', is_reasoning: false, context_length: 4096 }
const selected = []
window.fetch = async (input) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.origin)
  return Response.json(url.pathname === '/api/settings/models'
    ? { models: [unknown], total_count: 1, filtered_count: 1, returned_count: 1, has_more: false }
    : {})
}
createRoot(document.getElementById('root')).render(<main className="mx-auto max-w-3xl space-y-4 p-4">
  <section id="cards"><ModelPickerResults models={[unknown, known]} cards onChange={id => selected.push(id)} /></section>
  <section id="list"><ModelPickerResults models={[unknown, known]} onChange={id => selected.push(id)} /></section>
  <section id="settings"><Settings /></section>
</main>)

function verify() {
  const result = document.getElementById('result')
  const sections = ['cards', 'list', 'settings'].map(id => document.getElementById(id))
  if (sections.some(section => !section?.textContent.includes('Local model'))) return requestAnimationFrame(verify)
  try {
    for (const section of sections) {
      if (!section.textContent.includes('Reasoning: Unknown')) throw new Error('Unknown reasoning is missing in ' + section.id)
      if (!section.textContent.toLowerCase().includes('context: unknown')) throw new Error('Unknown context is missing in ' + section.id)
    }
    for (const section of sections.slice(0, 2)) {
      const buttons = section.querySelectorAll('button')
      if (buttons[1].textContent.includes('Reasoning: Unknown')) throw new Error('Known false reasoning is shown as unknown')
      buttons[0].click()
    }
    if (selected.length !== 2 || selected.some(id => id !== unknown.id)) throw new Error('Unknown metadata blocked selection')
    if (document.documentElement.scrollWidth > innerWidth) throw new Error('Model metadata overflows the viewport')
    result.textContent = 'PASS: independent unknown context and reasoning in settings and both pickers'
  } catch (error) {
    result.textContent = 'FAIL: ' + error.message
  }
}
requestAnimationFrame(verify)
