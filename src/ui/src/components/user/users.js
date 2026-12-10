import { maskBrand } from '../../utils/brand.js'

export const ROLES = ['viewer', 'developer', 'tenant_admin', 'root']

const LABELS = { viewer: 'shell.roles.viewer', developer: 'shell.roles.developer', tenant_admin: 'shell.roles.tenant_admin', root: 'shell.roles.root' }

// Role colours come from the Figma's Users screens; DESIGN.md's Signal Rule makes this its one exception.
const TONES = { root: 'violet', tenant_admin: 'info', developer: 'success', viewer: 'neutral' }

// The backend checks only sign-in below tenant_admin, so Viewer must not promise read-only access.
const NOTES = {
  root: 'adminUi.roleRootNote',
  tenant_admin: 'adminUi.roleTenantAdminNote',
  developer: 'adminUi.roleDeveloperNote',
  viewer: 'adminUi.roleViewerNote',
}

const level = (role) => ROLES.indexOf(role)

export function assignableRoles(actorRole) {
  const own = level(actorRole)
  return own < 0 ? [] : ROLES.slice(0, own + 1)
}

// The API lets an admin raise a role up to their own, but only root may create tenant admins or root users.
export function creatableRoles(actorRole) {
  const roles = assignableRoles(actorRole)
  return actorRole === 'root' ? roles : roles.filter((role) => role !== 'tenant_admin' && role !== 'root')
}

export function canManage(actorRole, targetRole) {
  const target = level(targetRole)
  return target >= 0 && target <= level(actorRole)
}

export function roleLabel(role, t) {
  return Object.hasOwn(LABELS, role) ? t(LABELS[role]) : role
}

export function roleTone(role) {
  return TONES[role] ?? 'neutral'
}

export function roleNote(role, t) {
  return Object.hasOwn(NOTES, role) ? t(NOTES[role]) : ''
}

// Tenant names are free text, so only a name two tenants share needs the internal ID to tell them apart.
export function tenantLabels(tenants) {
  const names = tenants.map((tenant) => maskBrand(tenant.name) || tenant.id)
  const uses = new Map()
  for (const name of names) uses.set(name, (uses.get(name) ?? 0) + 1)
  return Object.fromEntries(tenants.map((tenant, index) => [tenant.id, uses.get(names[index]) > 1 ? `${names[index]} (${tenant.id})` : names[index]]))
}

export const userId = (user) => user.id || user._id

export function addedOn(user, t, formatDate) {
  const date = formatDate(user.created_at, { day: 'numeric', month: 'short', year: 'numeric' })
  return date && t('adminUi.userAddedOn', { date })
}

export function lastSignIn(user, t, formatDate) {
  const date = formatDate(user.last_login, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  return date ? t('adminUi.userLastSignIn', { date }) : t('adminUi.userNeverSignedIn')
}

const isEnabled = (user) => user.enabled !== false

export function filterUsers(users, { query, role, status, tenant }) {
  const needle = query.trim().toLowerCase()
  return users.filter(
    (user) =>
      (!needle || [user.name, user.email, userId(user)].some((value) => String(value ?? '').toLowerCase().includes(needle))) &&
      (!role || user.role === role) &&
      (!status || (status === 'active') === isEnabled(user)) &&
      (!tenant || user.tenant_id === tenant),
  )
}

const COMPARE = {
  name: (a, b) => String(a.name ?? '').localeCompare(String(b.name ?? ''), undefined, { sensitivity: 'base' }),
  created_at: (a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')),
  last_login: (a, b) => String(a.last_login ?? '').localeCompare(String(b.last_login ?? '')),
}

export function sortUsers(users, { field, order }) {
  const sorted = [...users].sort(COMPARE[field] ?? COMPARE.name)
  return order === 'desc' ? sorted.reverse() : sorted
}

export function userChanges(user, form) {
  const current = { name: user.name, role: user.role, tenant_id: user.tenant_id ?? '', enabled: isEnabled(user) }
  const next = { ...form, name: form.name.trim() }
  if (!next.tenant_id) delete next.tenant_id
  return Object.fromEntries(Object.keys(current).filter((key) => key in next && next[key] !== current[key]).map((key) => [key, next[key]]))
}

export function detailsProblems({ name }) {
  return name.trim() ? {} : { name: 'adminUi.enterUserName' }
}

export function passwordProblem(password) {
  return password.length < 8 ? 'adminUi.passwordMinimum' : null
}

export function newUserProblems({ email, name, password, confirm }) {
  const problems = {}
  if (!name.trim()) problems.name = 'adminUi.enterUserName'
  const address = email.trim()
  if (!address) problems.email = 'adminUi.enterUserEmail'
  else if (!/^[^\s@]+@[^\s@]+$/.test(address)) problems.email = 'adminUi.invalidUserEmail'
  const passwordIssue = passwordProblem(password)
  if (passwordIssue) problems.password = passwordIssue
  if (confirm !== password) problems.confirm = 'adminUi.passwordMismatch'
  return problems
}
