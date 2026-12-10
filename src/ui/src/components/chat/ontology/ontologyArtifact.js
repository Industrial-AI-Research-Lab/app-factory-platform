import {apiFetch} from '../../../utils_api.js'
import {attachmentRawPath} from '../review/downloadAttachment.js'
import {ontologyError, validateOntology} from './ontologySchema.js'

export const MAX_ONTOLOGY_BYTES = 5 * 1024 * 1024

export async function loadOntology({projectId, reference, signal, request = apiFetch}) {
  if (!projectId || !reference || typeof reference.attachment_id !== 'string' ||
      !reference.attachment_id.trim() || !/^[0-9a-f]{64}$/.test(reference.sha256 || ''))
    throw ontologyError('invalid_reference', 'Нет точной ссылки на онтологию')
  const response = await request(attachmentRawPath(projectId, reference.attachment_id), {signal})
  if (!response.ok) throw ontologyError('download_failed', `Не удалось загрузить онтологию (HTTP ${response.status})`)
  const reader = response.body?.getReader()
  if (!reader) throw ontologyError('download_failed', 'Файл онтологии пуст')
  const chunks = []
  let size = 0
  try {
    for (;;) {
      signal?.throwIfAborted()
      const {done, value} = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_ONTOLOGY_BYTES) throw ontologyError('too_large', 'Файл больше 5 МиБ. Скачайте его для просмотра.')
      chunks.push(value)
    }
  } catch (error) {
    await reader.cancel().catch(() => {})
    throw error
  } finally { reader.releaseLock() }
  signal?.throwIfAborted()
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('')
  if (hash !== reference.sha256) throw ontologyError('checksum_mismatch', 'Контрольная сумма онтологии не совпадает. Обновите карточку.')
  let document
  try { document = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes)) }
  catch { throw ontologyError('invalid_ontology', 'Файл не содержит корректный JSON в UTF-8') }
  return validateOntology(document, reference)
}
