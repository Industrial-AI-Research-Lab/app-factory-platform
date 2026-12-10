import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import AppShell from '../src/components/AppShell'
import UserManagement from '../src/pages/UserManagement'
import { AuthProvider } from '../src/hooks/useAuth'
import { asTenantAdmin, installFakeBackend, notices, people, requests, show } from './users-page.backend.js'
import '../src/index.css'

const result = document.getElementById('result')
const failedLoad = new URLSearchParams(location.search).has('failList')
const inShell = new URLSearchParams(location.search).has('shell')

function assert(condition, message) {
  if (!condition) throw new Error(message)
}
async function waitFor(check, message, timeout = 4000) {
  const deadline = performance.now() + timeout
  for (;;) {
    const value = check()
    if (value) return value
    if (performance.now() > deadline) throw new Error(message)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}
const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
const byText = (scope, text) => [...scope.querySelectorAll('button')].find((button) => button.textContent.trim() === text)
const cards = () => [...document.querySelectorAll('[data-user-id]')]
const cardOf = (email) => cards().find((card) => card.textContent.includes(email))
const dialog = (title) => [...document.querySelectorAll('[role="dialog"]')].find((node) => node.querySelector('h2')?.textContent === title)
const field = (scope, name) => scope.querySelector(`[name="${name}"]`)
const radio = (scope, role) => scope.querySelector(`input[type="radio"][value="${role}"]`)
const labelled = (scope, text) => {
  const label = [...scope.querySelectorAll('label')].find((node) => node.textContent.trim() === text)
  return label && document.getElementById(label.htmlFor)
}
const search = () => document.querySelector('input[type="search"]')
const filtersButton = () => [...document.querySelectorAll('button[aria-expanded]')].find((button) => button.textContent.startsWith('Filters'))
const posts = () => requests.filter((request) => request.method === 'POST' && request.path === '/api/auth/users')
const lastPut = (id) => requests.filter((request) => request.method === 'PUT' && request.path === `/api/auth/users/${id}`).at(-1)?.body
const sent = (method, path, check = () => true) => requests.some((request) => request.method === method && request.path === path && check(request.body))
function type(input, value) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
function choose(select, value) {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, value)
  select.dispatchEvent(new Event('change', { bubbles: true }))
}
async function openUser(email) {
  const card = cardOf(email)
  card.focus()
  card.click()
  return waitFor(() => dialog('User details'), `${email} did not open their details`)
}
async function closeDetails(sheet) {
  byText(sheet, 'Close').click()
  await waitFor(() => !dialog('User details'), 'Close did not close the details')
}
async function openFilters() {
  const toggle = filtersButton()
  if (toggle.getAttribute('aria-expanded') !== 'true') toggle.click()
  await waitFor(() => toggle.getAttribute('aria-expanded') === 'true', 'Filters did not open')
  return document.getElementById(toggle.getAttribute('aria-controls'))
}

async function verifyRoot() {
  await waitFor(() => cardOf('anna@acme.example'), 'The users did not load')
  const list = cards()[0].closest('ul')
  assert(!/AppFactory/i.test(list.textContent), 'A brand name is not masked in the list')
  assert(list.textContent.includes('AppFactory Viewer') && list.textContent.includes('vera@AppFactory.local'), 'The masked name or email is missing')
  await waitFor(
    () => cardOf('anna@acme.example').textContent.includes('Acme') && cardOf('root@appfactory.local').textContent.includes('Platform team'),
    'Root does not see tenant names',
  )
  assert(cardOf('root@appfactory.local').textContent.includes('You'), 'Your own card is not marked')
  const boris = cardOf('boris@acme.example').textContent
  assert(boris.includes('Inactive') && boris.includes('Never signed in'), 'An inactive user who never signed in does not say so')
  assert(cards().map((card) => card.dataset.userId).join() === 'u-anna,u-boris,u-ops,u-root,u-long,u-vera', 'The list does not start sorted by name')

  // The app shell's sidebar leaves the page 1022px at a 1280px window; staging's longest email and tenant must still fit.
  const root = document.getElementById('root')
  root.style.width = '1022px'
  await frame()
  assert(root.scrollWidth <= root.clientWidth, `The page scrolls sideways beside the sidebar at 1280 (${root.scrollWidth} > ${root.clientWidth})`)
  assert(cards().every((card) => card.getBoundingClientRect().right <= root.getBoundingClientRect().right), 'A card runs out of view beside the sidebar at 1280')
  root.style.width = '360px'
  await frame()
  assert(root.scrollWidth <= root.clientWidth, `The page scrolls sideways on a phone (${root.scrollWidth} > ${root.clientWidth})`)
  root.style.width = ''

  type(search(), '  BORIS ')
  await waitFor(() => cards().length === 1 && cardOf('boris@acme.example'), 'Search did not narrow the list to Boris')
  type(search(), 'u-ops')
  await waitFor(() => cards().length === 1 && cardOf('ops@acme.example'), 'Search did not find a user by ID')
  type(search(), 'nobody')
  await waitFor(() => document.body.textContent.includes('No users match'), 'A search that finds nobody said nothing')
  byText(document, 'Clear search and filters').click()
  await waitFor(() => cards().length === people.length && search().value === '', 'Clearing did not bring everyone back')

  const panel = await openFilters()
  const gap = panel.getBoundingClientRect().top - filtersButton().getBoundingClientRect().bottom
  assert(gap >= 8 && getComputedStyle(panel).borderTopLeftRadius !== '0px', `The filters are not a box of their own below the Filters bar (gap ${gap}px)`)
  const tenantFilter = labelled(panel, 'Tenant')
  assert(tenantFilter, 'Root cannot filter by tenant')
  assert([...tenantFilter.options].map((option) => option.text).join() === 'All tenants,Platform team,Acme,AppFactory demo', 'The tenant filter does not list tenants by name: ' + [...tenantFilter.options].map((option) => option.text))
  const sortGroup = panel.querySelector('[role="group"]')
  assert(sortGroup && document.getElementById(sortGroup.getAttribute('aria-labelledby'))?.textContent === 'Sort' && labelled(sortGroup, 'Field') && labelled(sortGroup, 'Direction'), 'The sort fields are not grouped under Sort')
  choose(labelled(panel, 'Role'), 'developer')
  await waitFor(() => cards().length === 1 && cardOf('boris@acme.example'), 'The role filter did not narrow the list')
  assert(filtersButton().textContent.includes('1'), 'The Filters button does not count the filter in use')
  const clear = byText(panel, 'Clear filters')
  const clearText = document.createRange()
  clearText.selectNodeContents(clear)
  const statusLabel = [...panel.querySelectorAll('label')].find((label) => label.textContent.trim() === 'Status')
  assert(Math.abs(clearText.getBoundingClientRect().left - statusLabel.getBoundingClientRect().left) <= 1, 'Clear filters does not line up with the labels')
  clear.click()
  await waitFor(() => cards().length === people.length, 'Clear filters did not bring everyone back')
  choose(labelled(panel, 'Field'), 'last_login')
  choose(labelled(panel, 'Direction'), 'desc')
  await waitFor(() => cards()[0].dataset.userId === 'u-root' && cards().at(-1).dataset.userId === 'u-boris', 'Sorting by last sign-in did not put the newest first and never last')
  choose(labelled(panel, 'Field'), 'name')
  choose(labelled(panel, 'Direction'), 'asc')
  filtersButton().click()

  const anna = await openUser('anna@acme.example')
  await waitFor(() => document.activeElement === field(anna, 'name'), 'Focus did not start on Name')
  assert(field(anna, 'email').disabled, 'The email can be edited')
  const save = byText(anna, 'Save changes')
  assert(save.disabled, 'Save works before anything changed')
  radio(anna, 'developer').click()
  type(field(anna, 'name'), 'Anna P.')
  choose(field(anna, 'tenant_id'), 'AppFactory_demo')
  await waitFor(() => !save.disabled, 'Changing the user did not enable Save')
  save.click()
  await waitFor(() => !dialog('User details'), 'Saving did not close the details')
  const changes = lastPut('u-anna')
  assert(JSON.stringify(changes) === JSON.stringify({ name: 'Anna P.', role: 'developer', tenant_id: 'AppFactory_demo' }), 'Save sent more or less than what changed: ' + JSON.stringify(changes))
  await waitFor(() => cardOf('anna@acme.example')?.textContent.includes('Developer'), 'The card kept the old role')
  assert(cardOf('anna@acme.example').textContent.includes('AppFactory demo'), 'The card kept the old tenant or showed it unmasked')
  assert(notices.some((notice) => notice.title === 'Changes saved'), 'Saving raised no notice')
  await waitFor(() => document.activeElement === cardOf('anna@acme.example'), 'Focus did not return to the card')

  const vera = await openUser('vera@AppFactory.local')
  radio(vera, 'developer').click()
  byText(vera, 'Save changes').click()
  await waitFor(() => vera.querySelector('[role="alert"]')?.textContent === 'Storage is read-only', 'A failed save showed no reason')
  await closeDetails(vera)
  assert(cardOf('vera@AppFactory.local').textContent.includes('Viewer'), 'A failed save changed the card')

  const borisSheet = await openUser('boris@acme.example')
  field(borisSheet, 'enabled').click()
  byText(borisSheet, 'Save changes').click()
  await waitFor(() => !dialog('User details'), 'Saving did not close the details')
  assert(JSON.stringify(lastPut('u-boris')) === '{"enabled":true}', 'Activating sent the wrong changes: ' + JSON.stringify(lastPut('u-boris')))
  await waitFor(() => !cardOf('boris@acme.example').textContent.includes('Inactive'), 'The user still shows as inactive')

  const me = await openUser('root@appfactory.local')
  assert(me.querySelector('fieldset').disabled && field(me, 'enabled').disabled, 'You can change your own access or switch yourself off')
  assert(!byText(me, 'Delete') && byText(me, 'Reset password'), 'You can delete yourself, or cannot reset your own password')
  await closeDetails(me)

  const create = byText(document, 'Create user')
  create.focus()
  create.click()
  const sheet = await waitFor(() => dialog('Create user'), 'Create user did not open a sheet')
  await waitFor(() => document.activeElement === field(sheet, 'name'), 'Focus did not start on Name')
  byText(sheet, 'Create user').click()
  await waitFor(() => sheet.textContent.includes('Enter their name.'), 'An empty form named no problems')
  assert(sheet.textContent.includes('Enter the email they will sign in with.') && sheet.textContent.includes('Use at least 8 characters.'), 'The email or password problem is missing')
  assert(document.activeElement === field(sheet, 'name'), 'Focus did not move to the first problem')
  assert(posts().length === 0, 'An incomplete user was sent')
  assert(radio(sheet, 'viewer').checked, 'A new user does not start as Viewer')
  type(field(sheet, 'name'), 'Nina Smirnova')
  type(field(sheet, 'email'), 'anna@acme.example')
  type(field(sheet, 'password'), 'long enough')
  type(field(sheet, 'confirm'), 'long enougH')
  sheet.querySelector('button[aria-label="Show password"]').click()
  await waitFor(() => field(sheet, 'password').type === 'text', 'Show password did not show it')
  byText(sheet, 'Create user').click()
  await waitFor(() => sheet.textContent.includes('The passwords don’t match.'), 'A mistyped confirmation said nothing')
  assert(document.activeElement === field(sheet, 'confirm'), 'Focus did not move to the confirmation')
  type(field(sheet, 'confirm'), 'long enough')
  byText(sheet, 'Create user').click()
  await waitFor(
    () => field(sheet, 'email').getAttribute('aria-invalid') === 'true' && sheet.textContent.includes('This email is already registered. Use another email.'),
    'A duplicate email was not marked on the Email field',
  )
  assert(!sheet.querySelector('[role="alert"]'), 'A duplicate email still shows the server’s message at the top')
  assert(document.activeElement === field(sheet, 'email'), 'Focus did not move to the Email field')
  assert(dialog('Create user'), 'The sheet closed after a failed create')
  type(field(sheet, 'email'), 'nina@acme.example')
  choose(field(sheet, 'tenant_id'), '')
  byText(sheet, 'Create user').click()
  await waitFor(() => !dialog('Create user'), 'The sheet did not close after creating')
  const created = posts().at(-1).body
  assert(created.email === 'nina@acme.example' && created.name === 'Nina Smirnova' && created.role === 'viewer' && created.enabled === true, 'Create sent the wrong user: ' + JSON.stringify(created))
  assert(!('tenant_id' in created) && !('confirm' in created), 'Same as yours still sent a tenant, or the confirmation was sent')
  await waitFor(() => cardOf('nina@acme.example'), 'The new user did not appear')
  assert(notices.some((notice) => notice.title === 'User created'), 'Creating a user raised no notice')
  await waitFor(() => document.activeElement === create, 'Focus did not return to Create user')

  const annaAgain = await openUser('anna@acme.example')
  const resetButton = byText(annaAgain, 'Reset password')
  resetButton.focus()
  resetButton.click()
  const reset = await waitFor(() => dialog('Reset password'), 'Reset password did not open a dialog')
  byText(reset, 'Reset password').click()
  await waitFor(() => reset.textContent.includes('Use at least 8 characters.'), 'A short password named no problem')
  type(field(reset, 'new_password'), 'brand new pass')
  byText(reset, 'Reset password').click()
  await waitFor(() => !dialog('Reset password'), 'The dialog did not close after the reset')
  assert(sent('POST', '/api/auth/users/u-anna/reset-password', (body) => body.new_password === 'brand new pass'), 'The reset sent the wrong password')
  assert(notices.some((notice) => notice.title === 'Password reset'), 'Resetting raised no notice')
  await waitFor(() => document.activeElement === resetButton, 'Focus did not return to Reset password')
  assert(dialog('User details'), 'Resetting the password closed the details')
  await closeDetails(annaAgain)

  const order = cards().map((card) => card.dataset.userId)
  const next = order[order.indexOf('u-boris') + 1]
  const doomed = await openUser('boris@acme.example')
  byText(doomed, 'Delete').click()
  const remove = await waitFor(() => dialog('Delete user?'), 'Delete did not ask first')
  assert(remove.textContent.includes('Boris Ivanov (boris@acme.example) can no longer sign in.'), 'The question does not name the user')
  byText(remove, 'Delete user').click()
  await waitFor(() => !cardOf('boris@acme.example'), 'The deleted user stayed in the list')
  assert(sent('DELETE', '/api/auth/users/u-boris'), 'Deleting sent nothing')
  await waitFor(() => !dialog('User details') && !dialog('Delete user?'), 'A sheet or dialog stayed open after deleting')
  assert(notices.some((notice) => notice.title === 'User deleted'), 'Deleting raised no notice')
  await waitFor(() => document.activeElement?.dataset?.userId === next, 'Focus did not move to the next user after the delete')
}

async function verifyTenantAdmin() {
  await waitFor(() => cardOf('anna@acme.example'), 'The users did not load')
  assert(!cardOf('root@appfactory.local'), 'A tenant admin sees another tenant')
  assert(!cards().some((card) => /Acme|acme/.test(card.textContent.replace(/@acme\.example/g, ''))), 'A tenant admin sees tenant names')
  const panel = await openFilters()
  assert(!labelled(panel, 'Tenant'), 'A tenant admin can filter by tenant')
  filtersButton().click()

  const ops = await openUser('ops@acme.example')
  await waitFor(() => ops.contains(document.activeElement), 'Focus stayed behind a read-only sheet')
  assert(field(ops, 'name').disabled && ops.querySelector('fieldset').disabled, 'A tenant admin can edit a root user')
  assert(!byText(ops, 'Save changes') && !byText(ops, 'Delete') && !byText(ops, 'Reset password'), 'A tenant admin has actions on a root user')
  await closeDetails(ops)

  const boris = await openUser('boris@acme.example')
  const roles = [...boris.querySelectorAll('input[type="radio"]')].map((input) => input.value)
  assert(roles.join() === 'tenant_admin,developer,viewer', 'A tenant admin is offered the wrong roles to assign: ' + roles)
  assert(field(boris, 'tenant_id').disabled, 'A tenant admin can move a user to another tenant')
  await closeDetails(boris)

  byText(document, 'Create user').click()
  const sheet = await waitFor(() => dialog('Create user'), 'Create user did not open a sheet')
  const creatable = [...sheet.querySelectorAll('input[type="radio"]')].map((input) => input.value)
  assert(creatable.join() === 'developer,viewer', 'A tenant admin is offered roles the API refuses: ' + creatable)
  assert(!field(sheet, 'tenant_id'), 'A tenant admin can pick a tenant')
  type(field(sheet, 'name'), 'Olga')
  type(field(sheet, 'email'), 'olga@acme.example')
  type(field(sheet, 'password'), 'long enough')
  type(field(sheet, 'confirm'), 'long enough')
  byText(sheet, 'Create user').click()
  await waitFor(() => !dialog('Create user'), 'The sheet did not close after creating')
  assert(posts().at(-1).body.tenant_id === 'acme', 'A tenant admin created a user outside their tenant')
}

async function verifyFailedLoad() {
  await waitFor(() => document.body.textContent.includes('Users didn’t load'), 'A failed load did not say so')
  assert(document.body.textContent.includes('Database unavailable'), 'A failed load did not say why')
  byText(document, 'Try again').click()
  await waitFor(() => cardOf('anna@acme.example'), 'Try again did not load the users')
}

async function showState() {
  if (['failed', 'empty', 'loading'].includes(show)) return
  await waitFor(() => cardOf('anna@acme.example'), 'The users did not load')
  if (show === 'details') await openUser('anna@acme.example')
  if (show === 'self') await openUser('root@appfactory.local')
  if (show === 'readonly') await openUser('ops@acme.example')
  if (['new', 'errors', 'duplicate', 'password', 'password-errors'].includes(show)) {
    byText(document, 'Create user').click()
    const sheet = await waitFor(() => dialog('Create user'), 'Create user did not open a sheet')
    await waitFor(() => document.activeElement === field(sheet, 'name'), 'Focus did not start on Name')
    if (show === 'duplicate') {
      type(field(sheet, 'name'), 'Anna Petrova')
      type(field(sheet, 'email'), 'anna@acme.example')
      type(field(sheet, 'password'), 'long enough')
      type(field(sheet, 'confirm'), 'long enough')
    }
    if (['errors', 'duplicate', 'password-errors'].includes(show)) byText(sheet, 'Create user').click()
    if (show.startsWith('password')) {
      await frame()
      field(sheet, 'confirm').scrollIntoView({ block: 'end' })
    }
  }
  if (show === 'reset') byText(await openUser('anna@acme.example'), 'Reset password').click()
  if (show === 'delete') byText(await openUser('boris@acme.example'), 'Delete').click()
  if (show === 'filters') choose(labelled(await openFilters(), 'Role'), 'viewer')
  if (show === 'nomatch') type(search(), 'nobody')
}

installFakeBackend()
if (show) result.style.display = 'none'
createRoot(document.getElementById('root')).render(
  <MemoryRouter initialEntries={['/configurations/users']}>
    <AuthProvider>
      {inShell ? (
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/configurations/users" element={<UserManagement />} />
          </Route>
        </Routes>
      ) : (
        <UserManagement />
      )}
    </AuthProvider>
  </MemoryRouter>,
)
const run = show ? showState : failedLoad ? verifyFailedLoad : asTenantAdmin ? verifyTenantAdmin : verifyRoot
run()
  .then(() => {
    if (show) return
    result.dataset.status = 'passed'
    result.textContent = asTenantAdmin
      ? 'PASS: tenant admin: own tenant only, no tenant names or filter, root read-only, roles the API accepts, own tenant on create'
      : failedLoad
        ? 'PASS: a failed load says why and Try again loads the users'
        : 'PASS: root: cards, masking, fit at 1280, search, filters, sort, save only changes and its failure, activate, own record, create with problems, mismatch, duplicate and success, reset, delete and focus'
  })
  .catch((error) => {
    result.dataset.status = 'failed'
    result.textContent = 'FAIL: ' + error.message
  })
