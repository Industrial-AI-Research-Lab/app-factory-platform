import { createRoot } from 'react-dom/client'
import App from '../src/App.jsx'
import '../src/index.css'
import { setStoredTokens } from '../src/utils_auth.js'

const projectPath = '/monitor/preferences-project'
const projectApi = '/api/projects/preferences-project'
const params = new URLSearchParams(window.location.search)
const completed = params.has('completed')
const projectList = params.has('projectList')
const emptyLaunch = params.get('emptyLaunch')
const launchCatalog = params.get('launchCatalog')
const homeDefault = params.get('homeDefault')
const homeModel = homeDefault === 'none' ? null : homeDefault === 'system' ? 'openrouter/openai/old-model' : homeDefault === 'tenant' ? 'tenant/model' : 'openai/old-model'
let launchPayload
const closeProject = params.has('closeProject')
const files = params.get('files')
const confirmations = params.get('confirmations')
const stopAction = params.get('stopAction')
const outcomeFailure = params.get('outcomeFailure')
const revertWarning = params.get('revertWarning')
const deviceOnly = params.has('deviceOnly')
const savedWarm = params.has('savedWarm')
const oldApi = params.has('oldApi')
const createdAt = '2026-11-09T10:00:00Z'
const message = 'Build a report from the attached data'
const draft = 'Keep this follow-up while preferences change'
let preferences = { locale: 'en', theme: 'light', version: 0 }
if (deviceOnly) preferences = { locale: 'en', theme: 'dark', version: 7 }
if (savedWarm) preferences = { locale: 'en', theme: 'warm', version: 4 }
let profileRequested = false
let preferencePatchCount = 0
const profile = Promise.withResolvers()
const runConfigRematch = Promise.withResolvers()
const revertRequest = Promise.withResolvers()
const writes = []
let revertPreview
let projectEvents
let projectStatus = stopAction === 'stop-and-revert-latest' ? 'cancelled'
  : stopAction ? 'running' : outcomeFailure === 'unknown' ? 'failed' : null
let projectActionBody
const terminalFailure = { run_id: 'run-a', attempt_id: 'attempt-1', transition_id: 'run-a:attempt-1:terminal:failed' }
const incompleteRevert = { snapshot_id: 'snapshot-partial', workspace_restored: false, workspace_reason: 'restore_failed' }

const json = (data) => Response.json(data)
window.fetch = async (input, options = {}) => {
  const { pathname, searchParams } = new URL(typeof input === 'string' ? input : input.url, window.location.origin)
  if (pathname === '/api/auth/me') {
    profileRequested = true
    await profile.promise
    return json({
      user_id: 'preferences-user', email: 'viewer@example.test', name: 'Project viewer',
      role: 'viewer', tenant_id: 'test', preferences, preferences_write_enabled: !deviceOnly,
      ...(!oldApi && { preferences_warm_theme_supported: true }),
    })
  }
  if (pathname === '/api/auth/me/preferences' && options.method === 'PATCH') {
    preferencePatchCount += 1
    const { expected_version, ...changes } = JSON.parse(options.body)
    if (expected_version !== preferences.version) return jsonConflict()
    writes.push(changes)
    preferences = { ...preferences, ...changes, version: expected_version + 1 }
    if (preferences.theme === 'warm' && changes.theme !== 'warm' && searchParams.get('supports_warm_theme') !== 'true') {
      return json({ ...preferences, theme: 'system' })
    }
    return json(preferences)
  }
  if (homeDefault && pathname === '/api/settings/default-model') {
    return json({ model_id: searchParams.get('effective') === 'true' ? homeModel : 'openrouter/openai/old-model' })
  }
  if (homeDefault && pathname === '/api/configurations/workflows/') return json([{ _id: 'home-workflow', name: 'Home workflow', is_default: true }])
  if (homeDefault && pathname === '/api/configurations/run-configurations/') return json([])
  if (homeDefault && pathname === '/api/projects' && options.method === 'POST') {
    launchPayload = JSON.parse(options.body)
    return json({ project_id: 'preferences-project' })
  }
  if (pathname === '/api/projects') return json({ projects: [{
    project_id: 'preferences-project', title: closeProject ? 'AppFactory report' : 'Test report', tenant_id: 'test', status: closeProject ? 'running' : 'completed',
  }], total: 1 })
  if (emptyLaunch && pathname.startsWith('/api/configurations/workflows')) {
    return emptyLaunch === 'failed' ? new Response(null, { status: 503 }) : json([])
  }
  if (launchCatalog && pathname === '/api/configurations/workflows/') {
    return json([{ _id: 'AppFactory_workflow', name: 'AppFactory workflow', is_default: true }])
  }
  if (launchCatalog && pathname === '/api/configurations/run-configurations/') {
    return json([{ _id: 'live-config', name: 'AppFactory settings', is_default: true, description: 'AppFactory preset' }])
  }
  if (emptyLaunch && pathname === '/api/configurations/run-configurations/') return json([])
  if (launchCatalog && pathname === '/api/configurations/run-configurations/stale-config') {
    await runConfigRematch.promise
    return json({ _id: 'live-config', name: 'AppFactory settings' })
  }
  if (launchCatalog === 'error' && pathname === '/api/settings/default-model') return json({ model_id: 'test/model' })
  if (launchCatalog === 'error' && pathname.startsWith('/api/settings/model-config/')) {
    return Response.json({ detail: 'AppFactory config error' }, { status: 503 })
  }
  if (pathname === projectApi) return json({
    project_id: 'preferences-project', title: 'Test report', tenant_id: 'test',
    status: projectStatus ?? (completed ? 'completed' : confirmations === 'running' ? 'running' : 'initialized'),
    current_run_id: 'run-a', pending_approvals: [], user_prompt: message,
    created_at: createdAt, finished_at: completed ? '2026-11-09T10:12:00Z' : null,
    ...(outcomeFailure === 'configuration_error' && projectStatus === 'failed' && {
      terminal_attempt_id: terminalFailure.attempt_id, terminal_transition_id: terminalFailure.transition_id,
    }),
    ...(files === 'populated' && {
      artifacts: [{ path: '/output/AppFactory-report.txt', content: 'original file bytes', type: 'text', size_bytes: 2048, created_at: createdAt, creator: { kind: 'agent', agent_id: 'agent-a' } }],
      user_attachments: [
        { id: 'upload-a', source: 'user', filename: 'user-notes.txt' },
        { id: 'upload-b', source: 'agent', filename: 'agent-notes.txt' },
      ],
    }),
    ...(completed && {
      creator: { name: 'Alice' }, workflow_name: '研究 отчёт', run_config_id: 'config-a',
      run_config_name: 'Default', approval_mode: 'human', restarted_from: { project_id: 'source-a', title: 'Weekly report' },
      current_phase: 'planning', environment_id: 'env-1', deployments: [{ status: 'failed' }],
    }),
  })
  if (pathname === `${projectApi}/messages`) return json({
    messages: [{ id: 'message-a', sequence: 1, type: 'user', content: message, timestamp: '2026-11-09T10:00:00Z' }],
    latest_sequence: 1,
  })
  if (pathname === `${projectApi}/runs`) return json({
    runs: completed ? [{ run_id: 'run-a', trace_url: 'https://jaeger.example.test/trace/a' }] : [],
  })
  if (pathname === `${projectApi}/revert/preview`) {
    if (revertPreview === 'network') throw new TypeError('Failed to fetch')
    if (revertPreview === 'error') return new Response(null, { status: 500 })
    return json(revertPreview)
  }
  if (pathname === `${projectApi}/restart/preview`) return json({
    user_prompt: message,
    workflow: { name: '研究 отчёт', modified_after_launch: true, updated_at: createdAt },
    model: { model_id: 'openai/gpt-5', force_model: true },
    approval_mode: 'auto',
    files: [{ filename: 'данные.csv' }],
  })
  if (pathname === `${projectApi}/snapshots`) return json({ snapshots: [{ id: 'snapshot-a', label: 'Saved state', phase: 'AppFactory review' }] })
  if (stopAction && pathname === `${projectApi}/${stopAction}` && options.method === 'POST') {
    projectActionBody = JSON.parse(options.body)
    if (stopAction === 'stop-and-revert-latest') await revertRequest.promise
    projectStatus = stopAction === 'stop-and-revert-latest' ? 'initialized' : 'cancelled'
    return json({ status: projectStatus })
  }
  if (revertWarning && [`${projectApi}/revert`, `${projectApi}/stop-and-revert-latest`].includes(pathname)) return json(incompleteRevert)
  if (pathname === `${projectApi}/archive` && files === 'populated') return json({ refs: [
    { ref_id: 'archive-a', tool_id: 'data-tool', agent_id: 'agent-a', size_bytes: 2048, created_at: createdAt, data_copy: { format: 'geojson' } },
    { ref_id: 'archive-b', tool_id: 'plain-tool', agent_id: 'agent-b', size_bytes: 2048, created_at: createdAt },
  ] })
  if (pathname === `${projectApi}/events` || pathname === `${projectApi}/messages/stream`) {
    const stream = new ReadableStream({
      start(controller) {
        if (pathname.endsWith('/events')) {
          projectEvents = controller
          controller.enqueue(new TextEncoder().encode('event: replay_complete\ndata: {}\n\n'))
        }
        options.signal?.addEventListener('abort', () => controller.close(), { once: true })
      },
    })
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } })
  }
  if (options.method && options.method !== 'GET') throw new Error(`Unexpected ${options.method} ${pathname}`)
  return json({})
}

function jsonConflict() {
  return Response.json({ detail: { code: 'preferences_version_conflict' } }, { status: 409 })
}

function assert(condition, detail) {
  if (!condition) throw new Error(detail)
}

async function waitFor(predicate, detail) {
  const deadline = performance.now() + 6000
  let value
  while (!(value = predicate())) {
    if (performance.now() > deadline) throw new Error(detail)
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
  return value
}

const tab = (label) => [...document.querySelectorAll('[role="tab"]')].find((node) => node.textContent.trim().startsWith(label))

async function choosePreference(triggerLabel, choice) {
  await chooseFromMenu(await preferenceTrigger(triggerLabel), choice)
}

function preferenceTrigger(triggerLabel) {
  return waitFor(() => [...document.querySelectorAll('button[aria-haspopup="menu"]')]
    .find((node) => node.getClientRects().length && node.getAttribute('aria-label')?.startsWith(triggerLabel)), `${triggerLabel} switch is unavailable`)
}

async function chooseFromMenu(trigger, choice) {
  trigger.focus()
  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  const item = await waitFor(() => [...document.querySelectorAll('[role="menuitemradio"]')]
    .find((node) => node.textContent.trim() === choice), `${choice} is unavailable`)
  item.click()
  await waitFor(() => document.activeElement === trigger, 'The menu did not restore focus to its trigger')
}

const button = (name, container = document) => [...container.querySelectorAll('button')]
  .find((node) => node.textContent.trim() === name)
const waitForButton = (name) => waitFor(() => button(name), `Missing button ${name}`)

async function chooseStopAction(name) {
  const trigger = await waitForButton('Остановить')
  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  const item = await waitFor(() => [...document.querySelectorAll('[role="menuitem"]')]
    .find((node) => node.textContent.trim() === name), `Missing action ${name}`)
  item.click()
}

async function checkConfirmation(title, confirmLabel, ...text) {
  const dialog = await waitFor(() => document.querySelector('[role="dialog"]'), 'The confirmation did not open')
  const titleNode = document.getElementById(dialog.getAttribute('aria-labelledby'))
  assert(titleNode?.textContent === title, `Expected ${title}, got ${titleNode?.textContent}`)
  assert(button(confirmLabel, dialog), `Missing confirmation button ${confirmLabel}`)
  for (const value of text) assert(dialog.textContent.includes(value), `Missing confirmation text ${value}`)
  const cancel = button('Отмена', dialog)
  assert(cancel, 'The dismiss button is not localized')
  cancel.click()
  await waitFor(() => !document.querySelector('[role="dialog"]'), 'The confirmation did not close')
}

async function verifyConfirmations() {
  await choosePreference('Language', 'Русский')
  await waitFor(() => document.documentElement.lang === 'ru', 'The locale did not change')
  if (confirmations === 'running') {
    await chooseStopAction('Остановить')
    await checkConfirmation('Остановить текущий запуск?', 'Остановить', 'откатить проект до последнего сообщения')
  }
  const openRevert = async () => {
    if (confirmations === 'running') await chooseStopAction('Остановить и откатить')
    else (await waitForButton('Откатить до последнего сообщения')).click()
  }

  if (revertWarning) {
    if (revertWarning === 'event') {
      await waitFor(() => projectEvents, 'The live events stream did not connect')
      projectEvents.enqueue(new TextEncoder().encode(`id: 1820000000.0-1\nevent: project_reverted\ndata: ${JSON.stringify(incompleteRevert)}\n\n`))
    } else if (revertWarning === 'snapshot') {
      tab('Подробности').click()
      const snapshots = await waitFor(() => tab('Снимки'), 'Missing snapshots tab')
      snapshots.click()
      const reload = await waitForButton('Перезагрузить')
      reload.click()
      const revert = await waitForButton('Откатить')
      revert.click()
      const dialog = await waitFor(() => document.querySelector('[role="dialog"]'), 'Snapshot confirmation did not open')
      button('Откатить', dialog).click()
    } else {
      revertPreview = { resolved: { label: 'Saved state' } }
      await openRevert()
      const dialog = await waitFor(() => document.querySelector('[role="dialog"]'), 'Revert confirmation did not open')
      button('Остановить и откатить', dialog).click()
    }
    await waitFor(() => document.body.textContent.includes('Файлы среды могли восстановиться частично'), 'A partial revert did not show the localized files warning')
    assert(!document.body.textContent.includes('Проект возвращён к предыдущему состоянию'), 'A partial restore also showed a generic success toast')
    return
  }
  const prompt = 'Уточнение {{count}}' + '研'.repeat(400)
  revertPreview = {
    resolved: { label: '研究 отчёт' },
    prefill_input: prompt,
    message_for_user: 'Will revert to: 研究 отчёт',
  }
  await openRevert()
  await checkConfirmation('Остановить запуск и откатить последнее действие?', 'Остановить и откатить',
    'Точка отката по предварительным данным: 研究 отчёт', 'Черновик в предварительном просмотре:', `«${prompt.slice(0, 400)}»`)
  for (const [preview, description] of [
    [{ resolved: null, message_for_user: 'No revert points found. Will reset to baseline on revert.' }, 'Точек отката в предварительном просмотре нет'],
    [{ resolved: { label: '' }, prefill_input: '' }, 'вернуть проект к состоянию до последнего действия'],
    ['error', 'вернуть проект к состоянию до последнего действия'],
    ['network', 'вернуть проект к состоянию до последнего действия'],
  ]) {
    revertPreview = preview
    await openRevert()
    await checkConfirmation('Остановить запуск и откатить последнее действие?', 'Остановить и откатить', description)
  }

  const restart = await waitForButton('Запустить заново')
  restart.click()
  await checkConfirmation('Запустить проект заново?', 'Запустить заново',
    'Процесс: 研究 отчёт', 'Изменён после запуска', 'Модель: openai/gpt-5 (принудительно)', 'Подтверждение: Автоматическое', 'Файлы: данные.csv')

  const details = await waitFor(() => tab('Подробности'), 'The details tab did not appear')
  details.click()
  const snapshots = await waitFor(() => tab('Снимки'), 'The snapshots tab did not appear')
  snapshots.click()
  const reload = await waitForButton('Перезагрузить')
  reload.click()
  await waitFor(() => document.body.textContent.includes('AppFactory review'), 'The snapshot phase was not masked')
  const revert = await waitForButton('Откатить')
  revert.click()
  await checkConfirmation('Откатить до этого снимка?', 'Откатить', 'восстановится из этого снимка')
  const resume = await waitForButton('Вернуть и продолжить')
  resume.click()
  await checkConfirmation('Откатить и продолжить запуск?', 'Откатить и продолжить', 'запуск продолжится')
}

async function verifyStopOutcome() {
  await choosePreference('Language', 'Русский')
  await waitFor(() => document.documentElement.lang === 'ru', 'The locale did not change')
  const reverting = stopAction === 'stop-and-revert-latest'
  if (reverting) {
    revertPreview = { resolved: { label: 'Saved state' } }
    const revert = await waitForButton('Откатить до последнего сообщения')
    revert.click()
  } else {
    await chooseStopAction(stopAction === 'cancel' ? 'Отменить запуск' : 'Остановить')
  }
  if (stopAction !== 'cancel') {
    const dialog = await waitFor(() => document.querySelector('[role="dialog"]'), 'Action confirmation did not open')
    button(reverting ? 'Остановить и откатить' : 'Остановить', dialog).click()
  }
  const reason = () => document.querySelector('section[aria-labelledby] h2')?.nextElementSibling?.textContent
  const [russian, chinese, wireReason] = {
    cancel: ['Запуск отменён пользователем.', '运行已由用户取消。', 'Cancelled by user from UI'],
    stop: ['Запуск остановлен пользователем.', '运行已由用户停止。', 'Stopped by user'],
    'stop-and-revert-latest': ['Останавливаем запуск и откатываемся до последнего действия…', '正在停止运行并回退到上一次操作…', 'Stopped and revert to previous user action'],
  }[stopAction]
  await waitFor(() => reason() === russian, 'The outcome did not show a Russian reason')
  assert(projectActionBody?.reason === wireReason, 'Changing the display language altered the API reason')
  await choosePreference('Язык', '简体中文')
  await waitFor(() => reason() === chinese, 'The outcome did not update the reason to Chinese')
  if (reverting) {
    revertRequest.resolve()
    await waitFor(() => document.querySelector('section[aria-labelledby] h2')?.textContent === '可以发送下一条消息', 'The project did not become ready after the revert')
  }
}

async function verifyFailureOutcome() {
  await choosePreference('Language', 'Русский')
  await waitFor(() => document.documentElement.lang === 'ru', 'The locale did not change')
  const failure = {
    timeout: {
      error: 'Workflow exceeded run_timeout_seconds=1800 at node report',
      ru: 'Достигнут лимит времени запуска: 30 минут.', zh: '运行已达到 30 分钟的时间上限。',
    },
    invalid_workflow: {
      error: 'Workflow has no nodes', code: 'invalid_workflow',
      ru: 'Запуск не начался из-за ошибки в описании рабочего процесса.', zh: '工作流定义无效，无法开始运行。',
    },
    configuration_error: {
      error: "A2A node missing 'server_id'", code: 'configuration_error',
      ru: 'Запуск остановлен из-за ошибки конфигурации.', zh: '运行因配置错误而停止。',
    },
  }[outcomeFailure]
  if (failure) {
    await waitFor(() => projectEvents, 'The live events stream did not connect')
    projectStatus = 'failed'
    const data = { error: failure.error, error_type: failure.code, status: 'failed' }
    const event = outcomeFailure === 'configuration_error'
      ? { type: 'terminal_sync', data: { event: { event_id: '1820000000.0-1', type: 'project_failed', data: { ...data, ...terminalFailure } } } }
      : { type: 'project_failed', data }
    projectEvents.enqueue(new TextEncoder().encode(`id: 1820000000.0-1\nevent: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`))
  }
  const heading = await waitFor(() => [...document.querySelectorAll('section[aria-labelledby] h2')]
    .find(node => node.textContent === 'Запуск остановился с ошибкой'), 'The failed outcome did not appear')
  const outcome = heading.closest('section')
  if (!failure) {
    assert(!outcome.querySelector('details'), 'The translated generic reason was shown as technical detail')
    return
  }
  await waitFor(() => outcome.textContent.includes(failure.ru), 'The failure summary was not localized')
  assert(outcome.querySelector('details pre')?.textContent === failure.error, 'Technical failure detail was changed')
  await choosePreference('Язык', '简体中文')
  await waitFor(() => outcome.textContent.includes(failure.zh), 'The failure summary did not follow the new language')
  assert(outcome.querySelector('details pre')?.textContent === failure.error, 'Changing the language changed the technical failure detail')
}

async function verify() {
  window.history.replaceState(null, '', emptyLaunch || launchCatalog || homeDefault ? '/' : projectList || closeProject ? '/projects' : projectPath)
  if (launchCatalog === 'stale') localStorage.setItem('AppFactory:home:selection', JSON.stringify({ kind: 'run_config', id: 'stale-config' }))
  if (launchCatalog === 'error') localStorage.setItem('AppFactory:home:selection', JSON.stringify({ kind: 'model', id: 'test/model' }))
  const themeKey = 'appfactory:guest-preferences:theme'
  if (savedWarm) {
    assert(matchMedia('(prefers-color-scheme: dark)').matches, 'Run savedWarm with the device set to Dark')
    localStorage.setItem(themeKey, 'light')
  }
  await setStoredTokens('preferences-fixture', 'preferences-fixture-refresh')
  createRoot(document.getElementById('root')).render(<App />)
  await waitFor(() => profileRequested, 'The app did not request its profile')
  assert(!document.querySelector('[role="tablist"]'), 'The monitor appeared before the profile arrived')
  if (savedWarm) {
    const root = document.documentElement
    assert(root.dataset.theme === 'light', 'The conflicting local palette was not present before the account arrived')
    const localSurface = getComputedStyle(root).backgroundColor
    let firstView
    const observer = new MutationObserver(() => {
      if (!tab('Conversation')) return
      const { backgroundColor, colorScheme } = getComputedStyle(root)
      firstView = { theme: root.dataset.theme, backgroundColor, colorScheme }
      observer.disconnect()
    })
    observer.observe(document.getElementById('root'), { childList: true, subtree: true })
    profile.resolve()
    await waitFor(() => firstView, 'The workspace did not appear after the account profile')
    assert(firstView.theme === 'warm' && firstView.backgroundColor !== localSurface, 'The first workspace view did not use the saved Warm palette')
    assert(firstView.colorScheme === 'light', 'Warm did not use the light native scheme on a dark device')
    assert(preferencePatchCount === 0 && localStorage.getItem(themeKey) === 'light', 'Reading saved Warm wrote a new preference')
    await choosePreference('Language', 'Русский')
    await waitFor(() => [...document.querySelectorAll('[role="status"]')].some(node => node.textContent.trim() === 'Настройки сохранены'),
      'The language save was not confirmed')
    assert(root.dataset.theme === 'warm', 'A language save replaced the saved Warm palette')
    document.getElementById('result').textContent = 'PASS: saved Warm applies on first render and survives a language save'
    return
  }
  profile.resolve()

  if (homeDefault) {
    await waitFor(() => (JSON.parse(localStorage.getItem('AppFactory:home:selection') || 'null')?.id ?? null) === homeModel, 'Home selected the global model instead of the effective tenant model')
    if (params.has('preview')) {
      document.getElementById('result').textContent = 'PASS: effective organization default displayed on Home'
      return
    }
    const composer = await waitFor(() => document.querySelector('textarea'), 'Missing project prompt')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(composer, 'Run with my organization model')
    composer.dispatchEvent(new Event('input', { bubbles: true }))
    await waitFor(() => button('Start Project')?.disabled === false, 'Home did not enable project launch')
    button('Start Project').click()
    await waitFor(() => launchPayload, 'Home did not submit the project')
    assert(homeModel
      ? launchPayload.model_id === homeModel && launchPayload.force_model === true
      : !('model_id' in launchPayload) && !('force_model' in launchPayload), 'Home changed the selected route or forced an unsaved fallback in the launch payload')
    assert(!launchPayload.run_config_id, 'Home added a run configuration to a model-only launch')
    document.getElementById('result').textContent = 'PASS: effective organization default survives Home initialization and project launch'
    return
  }

  if (oldApi) {
    const trigger = await preferenceTrigger('Theme')
    trigger.focus()
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    const options = await waitFor(() => {
      const items = [...document.querySelectorAll('[role="menuitemradio"]')]
      return items.length && items
    }, 'Theme options did not appear')
    assert(!options.some(node => node.textContent.trim() === 'Warm'), 'An older API offered the Warm account palette')
    const dark = options.find(node => node.textContent.trim() === 'Dark')
    assert(dark, 'Dark was unavailable on the older API')
    dark.click()
    await waitFor(() => document.activeElement === trigger, 'The theme menu did not restore focus')
    await choosePreference('Language', 'Русский')
    await waitFor(() => [...document.querySelectorAll('[role="status"]')].some(node => node.textContent.trim() === 'Настройки сохранены'),
      'The language save was not confirmed')
    assert(preferences.locale === 'ru' && preferences.theme === 'dark', 'The older API did not save language and Dark')
    assert(preferencePatchCount === 2, 'A preference produced an extra write')
    document.getElementById('result').textContent = 'PASS: the older API saves language and Dark without offering Warm'
    return
  }

  if (stopAction) {
    await verifyStopOutcome()
    document.getElementById('result').textContent = 'PASS: stopped outcome follows the interface language and preserves the API reason'
    return
  }

  if (outcomeFailure) {
    await verifyFailureOutcome()
    document.getElementById('result').textContent = 'PASS: failed outcome localizes its explanation and preserves actual technical details'
    return
  }

  if (emptyLaunch) {
    const failed = emptyLaunch === 'failed'
    const english = failed ? 'Workflows could not be loaded.' : 'No workflows yet.'
    await waitFor(() => document.body.textContent.includes(english), 'The workflow state did not appear')
    const composer = await waitFor(() => document.querySelector('textarea'), 'Missing project prompt')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(composer, 'A project without a workflow')
    composer.dispatchEvent(new Event('input', { bubbles: true }))
    assert((await waitForButton('Start Project')).disabled, 'A project without a workflow can be started')
    await choosePreference('Language', 'Русский')
    await waitFor(() => document.documentElement.lang === 'ru', 'The locale did not change')
    if (failed) {
      assert(document.body.textContent.includes('Не удалось загрузить рабочие процессы.'), 'The workflow request error was not localized')
      assert(!document.body.textContent.includes('Рабочих процессов пока нет.'), 'A failed workflow request was shown as an empty list')
    } else {
      const builder = [...document.querySelectorAll('a[href="/workflow-builder"]')]
        .find((link) => link.textContent.trim() === 'Создать в конструкторе рабочих процессов')
      assert(builder, 'Missing localized workflow builder link in the empty state')
    }
    assert((await waitForButton('Запустить проект')).disabled, 'Changing locale enabled a project without a workflow')
    document.getElementById('result').textContent = 'PASS: workflow failure and empty states prevent launch and explain what to do in the selected language'
    return
  }

  if (launchCatalog) {
    const option = await waitFor(() => document.querySelector('option[value="AppFactory_workflow"]'), 'The raw workflow identifier was changed')
    assert(option.textContent === 'AppFactory workflow (default)', 'Workflow label was not masked')
    await choosePreference('Language', 'Русский')
    await waitFor(() => document.documentElement.lang === 'ru', 'The locale did not change')
    assert(option.textContent === 'AppFactory workflow (по умолчанию)', 'The default label was not localized')
    if (launchCatalog === 'error') {
      await waitFor(() => document.body.textContent.includes('Не удалось загрузить конфигурацию модели.'), 'The model config error was not localized')
      assert(!document.body.textContent.includes('AppFactory config error'), 'A raw model error appeared')
    } else {
      const composer = await waitFor(() => document.querySelector('textarea'), 'Missing project prompt')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(composer, 'Use the configured workflow')
      composer.dispatchEvent(new Event('input', { bubbles: true }))
      if (launchCatalog === 'stale') {
        assert((await waitForButton('Запустить проект')).disabled, 'A stale run configuration could be submitted')
        runConfigRematch.resolve()
      }
      const picker = await waitFor(() => [...document.querySelectorAll('button')]
        .find((node) => node.textContent.includes('AppFactory settings (по умолчанию)')), 'The default run configuration label was not masked and localized')
      await waitFor(() => button('Запустить проект')?.disabled === false, 'Valid workflow and config did not enable launch')
      picker.click()
      await waitFor(() => [...document.querySelectorAll('button')].some((node) => node.textContent.includes('AppFactory preset')), 'The run config description was not masked')
      assert(!document.body.textContent.includes('AppFactory preset'), 'Raw config description was displayed')
    }
    document.getElementById('result').textContent = 'PASS: launch catalog preserves workflow IDs and localizes names, errors and pending selections'
    return
  }

  if (closeProject) {
    await choosePreference('Language', 'Русский')
    await waitFor(() => document.documentElement.lang === 'ru', 'The locale did not change')
    const close = await waitForButton('Закрыть')
    close.click()
    await checkConfirmation('Закрыть 1 проект?', 'Закрыть 1 проект', '«AppFactory report»')
    document.getElementById('result').textContent = 'PASS: the localized project-close confirmation masks the displayed project name'
    return
  }

  if (projectList) {
    await choosePreference('Language', 'Русский')
    await waitFor(() => document.documentElement.lang === 'ru', 'The locale did not change')
    const restart = await waitForButton('Перезапустить')
    restart.click()
    await checkConfirmation('Запустить проект заново?', 'Запустить заново',
      'Процесс: 研究 отчёт', 'Изменён после запуска', 'Модель: openai/gpt-5 (принудительно)', 'Подтверждение: Автоматическое', 'Файлы: данные.csv')
    document.getElementById('result').textContent = 'PASS: localized project-list restart confirmation preserves preview data'
    return
  }

  const conversation = await waitFor(() => tab('Conversation'), 'The project monitor did not load')
  const root = document.documentElement
  if (files) {
    await choosePreference('Language', 'Русский')
    await waitFor(() => root.lang === 'ru', 'The locale did not change')
    const filesTab = await waitFor(() => tab('Файлы'), 'Missing localized files tab')
    filesTab.click()
    const panel = await waitFor(() => document.querySelector('[role="tabpanel"]'), 'Missing files panel')
    for (const [choice, appearance] of [['Тёмное', 'dark'], ['Тёплое', 'warm'], ['Светлое', 'light']]) {
      await choosePreference('Оформление', choice)
      await waitFor(() => root.dataset.theme === appearance && preferences.theme === appearance, 'The files palette was not applied and saved')
      assert(filesTab.getAttribute('aria-selected') === 'true' && panel.isConnected, 'Changing appearance replaced the files tab')
    }
    if (files === 'populated') {
      const date = new Date(createdAt).toLocaleString('ru')
      assert(panel.textContent.includes(`Сохранено ${date} · 2,0 KB`), 'Artifact date or size was not localized')
      assert(panel.textContent.includes('Создатель: agent-a'), 'Artifact creator was not shown')
      const view = await waitFor(() => button('Просмотреть', panel), 'The generated artifact could not be previewed')
      view.click()
      const preview = await waitFor(() => document.querySelector('[role="dialog"][aria-label="Предпросмотр файла «AppFactory-report.txt»"]'), 'The file preview label was not localized and masked')
      assert(preview.querySelector('[title="/output/AppFactory-report.txt"]'), 'The file path tooltip was not masked')
      button('Закрыть', preview).click()
      const archive = await waitFor(() => [...panel.querySelectorAll('button[aria-expanded]')]
        .find((node) => node.textContent.includes('Большие результаты инструментов')), 'Missing tool outputs section')
      archive.click()
      const outputs = archive.parentElement
      await waitFor(() => outputs.textContent.includes(`Создано ${date}`), 'Tool output timestamp was not localized')
      assert([...outputs.querySelectorAll('button')].filter(node => node.textContent.includes('Скачать данные · .geojson')).length === 1, 'Only the tool output with a data copy should offer its download')
      for (const [heading, filename, other] of [
        ['Загружено пользователем', 'user-notes.txt', 'agent-notes.txt'],
        ['Создано агентами', 'agent-notes.txt', 'user-notes.txt'],
      ]) {
        const toggle = await waitFor(() => [...panel.querySelectorAll('button[aria-expanded]')]
          .find((node) => node.textContent.includes(heading)), `Missing attachment section ${heading}`)
        toggle.click()
        const section = toggle.parentElement
        await waitFor(() => section.textContent.includes(filename), `The wrong file is listed under ${heading}`)
        assert(!section.textContent.includes(other), `The file from another source is listed under ${heading}`)
      }
    } else {
      assert(panel.textContent.includes('Файлов пока нет'), 'The files empty state was not localized')
    }
    document.getElementById('result').textContent = 'PASS: file states and attachment sources render in the selected language'
    return
  }
  if (deviceOnly) {
    const localeKey = 'appfactory:guest-preferences:locale'
    assert(root.dataset.theme === 'dark', 'The saved account palette was not shown before a device choice')
    assert(!document.querySelector('header').textContent.includes('Account preferences are read-only.'), 'Rollout mode showed a read-only warning')
    await choosePreference('Theme', 'Warm')
    await waitFor(() => root.dataset.theme === 'warm', 'The local Warm palette did not apply')
    assert(localStorage.getItem(themeKey) === 'warm' && localStorage.getItem(localeKey) === null, 'The local Warm choice did not stay independent of language')
    await choosePreference('Language', 'Русский')
    await waitFor(() => root.lang === 'ru', 'The local language did not change')
    assert(localStorage.getItem(localeKey) === 'ru', 'The local language was not saved')
    assert(writes.length === 0 && preferences.version === 7, 'A device choice wrote to the account')
    localStorage.removeItem(localeKey)
    window.dispatchEvent(new StorageEvent('storage', { key: localeKey }))
    await waitFor(() => root.lang === 'en', 'Removing a local override did not restore the saved account language')
    document.getElementById('result').textContent = 'PASS: rollout-disabled preferences stay editable on this device'
    return
  }
  assert(root.dataset.theme === 'light' && root.lang === 'en', 'The first project view used the wrong preferences')
  if (confirmations) {
    await verifyConfirmations()
    document.getElementById('result').textContent = 'PASS: localized monitor confirmations preserve preview data'
    return
  }
  if (completed) {
    tab('Details').click()
    for (const [trigger, choice, locale, status, started, ran, ...metadata] of [
      ['Language', 'Русский', 'ru', 'Завершён', 'Запущен', 'Выполнялся 12 мин',
        'Автор запуска Alice', 'Процесс: 研究 отчёт', 'Конфигурация запуска: Default', 'Ручное подтверждение', 'Перезапущен из «Weekly report»', 'Открыть в Jaeger'],
      ['Язык', '简体中文', 'zh-Hans', '已完成', '开始于', '运行了 12 分钟',
        '启动者 Alice', '工作流: 研究 отчёт', '运行配置: Default', '人工审批', '从“Weekly report”重新运行', '在 Jaeger 中打开'],
    ]) {
      await choosePreference(trigger, choice)
      await waitFor(() => root.lang === locale && preferences.locale === locale, 'The selected language was not applied and saved')
      const date = new Date(createdAt).toLocaleString(locale)
      const summary = document.querySelector('[role="tabpanel"] section')
      const outcome = [...document.querySelectorAll('section[aria-labelledby]')].find(node => !node.closest('[role="tabpanel"]'))
      assert([...document.querySelectorAll('header span')].some(node => node.textContent === status), `Completed status was not localized to ${locale}`)
      assert(summary?.textContent.includes(`${started} ${date}`), `Launch date was not localized to ${locale}`)
      assert(summary?.textContent.includes(ran), `Launch duration was not localized to ${locale}`)
      for (const value of metadata) assert(summary?.textContent.includes(value), `Launch metadata is missing ${value}`)
      assert(outcome?.textContent.includes(ran), `Outcome duration was not localized to ${locale}`)
      const overview = document.querySelector('[role="tabpanel"] [role="tabpanel"]')
      const [phase, unavailable] = locale === 'ru' ? ['Планирование', 'Нет данных'] : ['规划', '暂无数据']
      assert(overview?.textContent.includes(phase), `Built-in phase was not localized to ${locale}`)
      assert(overview.textContent.split(unavailable).length === 3, `Missing repo path or deployment domain was not localized to ${locale}`)
    }
    document.getElementById('result').textContent = 'PASS: launch summary and run timing in the selected language'
    return
  }
  assert([...document.querySelectorAll('header span')].some(node => node.textContent === 'Ready'), 'A project between runs did not show Ready')
  conversation.click()
  const composer = await waitFor(() => document.querySelector('[role="tabpanel"] textarea:not(:disabled)'), 'The chat composer did not load')
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(composer, draft)
  composer.dispatchEvent(new Event('input', { bubbles: true }))

  for (const [languageMenu, language, locale, conversationLabel, themeMenu, choices] of [
    [null, null, 'en', 'Conversation', 'Theme', [['Light', 'light'], ['Dark', 'dark'], ['Warm', 'warm']]],
    ['Language', '简体中文', 'zh-Hans', '对话', '主题', [['浅色', 'light'], ['深色', 'dark'], ['暖色', 'warm']]],
    ['语言', 'Русский', 'ru', 'Диалог', 'Оформление', [['Светлое', 'light'], ['Тёмное', 'dark'], ['Тёплое', 'warm']]],
  ]) {
    if (language) await choosePreference(languageMenu, language)
    await waitFor(() => root.lang === locale && preferences.locale === locale, 'The selected language was not applied and saved')
    for (const [choice, appearance] of choices) {
      if (preferences.theme !== appearance) await choosePreference(themeMenu, choice)
      await waitFor(() => root.dataset.theme === appearance && preferences.theme === appearance, 'The palette was not applied and saved')
      assert(getComputedStyle(root).colorScheme === (appearance === 'dark' ? 'dark' : 'light'), `${appearance} used the wrong native scheme`)
      assert(window.location.pathname === projectPath, 'Changing preferences navigated away from the project')
      assert(tab(conversationLabel)?.getAttribute('aria-selected') === 'true', 'The conversation tab lost selection')
      assert(document.querySelector('[role="tabpanel"] textarea') === composer && composer.value === draft, 'The chat composer lost its draft')
    }
  }
  assert(writes.length === 10, 'A preference produced an extra write')
  if (matchMedia('(max-width: 1023px)').matches) {
    document.querySelector('button[aria-label="Открыть меню навигации"]').click()
    const personal = await waitFor(() => document.querySelector('#app-navigation button[aria-haspopup="menu"]'), 'The personal menu did not open')
    await chooseFromMenu(personal, 'Светлое')
    await waitFor(() => preferences.theme === 'light' && getComputedStyle(root).colorScheme === 'light', 'The personal menu did not apply and save the light theme')
    const savedStatuses = () => [...document.querySelectorAll('[role="status"]')]
      .filter((node) => node.getClientRects().length && node.textContent.trim() === 'Настройки сохранены')
    await waitFor(() => savedStatuses().length, 'The save status was not visible')
    const [status, duplicate] = savedStatuses()
    assert(status.closest('#app-navigation') && !duplicate, 'The open drawer must show the only visible save status')
  }
  document.getElementById('result').textContent = 'PASS: profile before first display, keyboard menus, language and theme writes, preserved project, tab and draft'
}

verify().catch((error) => {
  document.getElementById('result').textContent = `FAIL: ${error.message}`
})
