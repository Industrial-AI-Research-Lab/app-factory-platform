export async function checkWorkflowControls({ $, $$, button, waitFor, showPrompts, type, assert, system }) {
  const mode = $('[role="group"][aria-label="Editor mode"]')
  assert(mode && button('Visual', mode)?.getAttribute('aria-pressed') === 'true', 'The active Visual tab is not announced')
  assert(button('Visual', mode).getBoundingClientRect().height === button('JSON', mode).getBoundingClientRect().height, 'Editor mode buttons have different heights')
  assert(!button('Visual', mode).classList.contains('bg-action'), 'The selected mode uses the primary action style')
  const short = $('textarea[placeholder="Short description"]')
  assert(short.rows === 2 && getComputedStyle(short).resize === 'vertical', 'The short description is not vertically resizable')
  assert(short.getBoundingClientRect().top > mode.getBoundingClientRect().top, 'The short description is not below the toolbar')
  const long = button('Long description') || $$('button').find(el => el.textContent.trim().startsWith('Long description'))
  if (long.getAttribute('aria-expanded') === 'true') long.click()
  await waitFor(() => !$('textarea[placeholder="Optional workflow details"]'), 'The long description did not collapse')
  long.click()
  await waitFor(() => $('textarea[placeholder="Optional workflow details"]'), 'The long description did not expand')
  assert($$('a').some(el => el.textContent.trim() === '5 projects' && el.href.includes(system.id)), 'The workflow project count is not linked next to authorship')

  await showPrompts(true)
  const previousCount = $$('input[placeholder="Name"]').length
  button('Add prompt').click()
  await waitFor(() => $$('input[placeholder="Name"]').length > previousCount, 'The new prompt row did not appear')
  const promptName = $$('input[placeholder="Name"]').at(-1)
  await type(promptName, 'AppFactory prompt')
  await waitFor(() => button('Save').disabled, 'Invalid prompt did not disable Save')
  assert(document.body.textContent.includes('AppFactory prompt'), 'Invalid prompt validation did not render its display name')
  const promptToggle = $$('button[aria-expanded]').find(el => el.textContent.includes('Example prompts'))
  promptToggle.click()
  assert(promptToggle.getAttribute('aria-expanded') === 'true', 'An invalid prompt did not keep its section open')
  $$('button[title="Remove prompt"]').at(-1).click()
  await waitFor(() => !button('Save').disabled, 'Removing the invalid prompt did not re-enable Save')
}

export async function checkOperationFailures({ $, button, waitFor, trigger, assert, notices, setRefuseOperation }) {
  for (const [method, label, title] of [['PUT', 'Save', 'Save failed'], ['POST', 'Clone', 'Clone failed'], ['DELETE', 'Delete', 'Workflow still in use']]) {
    setRefuseOperation(method)
    const before = notices.length
    await waitFor(() => button(label) && !button(label).disabled, `${label}: action is unavailable`)
    button(label).click()
    if (method === 'POST') {
      await waitFor(() => $('[role="dialog"]'), 'Clone target dialog did not open')
      button('Clone', $('[role="dialog"]')).click()
    }
    await waitFor(() => notices.length > before, `${label}: failure did not produce a notice`)
    const notice = notices.at(-1)
    assert(notice.variant === 'error' && notice.title === title, `${label}: unexpected notice ${notice.title}`)
    assert(trigger().textContent.includes('HITLTest'), `${label}: failure changed the current workflow`)
    assert(!String(notice.message).includes('AppFactory'), `${label}: notice displayed raw technical detail`)
    if (method === 'DELETE') assert(notice.action?.label === 'Show these projects', 'Blocked deletion has no project navigation action')
  }
  setRefuseOperation(null)
}

export async function checkClone({ $, button, waitFor, trigger, assert, notices, system }) {
  await waitFor(() => button('Clone') && !button('Clone').disabled, 'Clone is unavailable')
  button('Clone').click()
  await waitFor(() => $('[role="dialog"]'), 'Clone target dialog did not open')
  button('Clone', $('[role="dialog"]')).click()
  await waitFor(() => trigger().textContent.includes('HITLTest (Copy)'), 'The clone did not open under its display name')
  assert(notices.at(-1)?.title === 'Copy created: "HITLTest (Copy)"', 'The clone toast used the wire name')
  trigger().click()
  await waitFor(() => $(`[role="option"][data-workflow-id="${system.id}"]`), 'The original workflow is missing after Clone')
  $(`[role="option"][data-workflow-id="${system.id}"]`).click()
  await waitFor(() => trigger().textContent.includes('HITLTest') && !trigger().textContent.includes('(Copy)'), 'The original workflow did not reopen')
}

export async function checkDagFailures({ $, button, editor, editorFrame, trigger, waitFor, assert, notices, rejectDag }) {
  const reason = "Cycle detected involving nodes: ['plan']"
  button('JSON').click()
  await waitFor(() => editorFrame()?.getAttribute('aria-busy') === 'false' && editor()?.getValue().includes('"edges"'), 'The JSON editor did not load the workflow')
  const initial = editor().getValue()
  const workflow = JSON.parse(initial)
  workflow.edges.push({ from: 'plan', to: 'plan' })
  editor().getModel().setValue(JSON.stringify(workflow))
  await waitFor(() => trigger().textContent.includes('*'), 'The editor did not accept the JSON draft')
  rejectDag(reason)

  for (const [label, title] of [['Save', 'Save failed'], ['Clone', 'Clone failed']]) {
    const before = notices.length
    await waitFor(() => !button(label).disabled, `${label}: the JSON draft did not reach the editor`)
    button(label).click()
    if (label === 'Clone') {
      await waitFor(() => $('[role="dialog"]'), 'Clone target dialog did not open')
      button('Clone', $('[role="dialog"]')).click()
    }
    await waitFor(() => notices.length > before, `${label}: no notice for the rejected DAG`)
    const notice = notices.at(-1)
    assert(notice.title === title && notice.message?.includes(reason), `${label}: the notice lost the cycle nodes (${notice.title})`)
    await waitFor(() => document.body.textContent.includes(reason), `${label}: the banner lost the cycle nodes`)
  }

  rejectDag(null)
  editor().getModel().setValue(initial)
  button('Visual').click()
}
