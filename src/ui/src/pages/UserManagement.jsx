import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Plus, RefreshCw, Search, Users } from 'lucide-react'
import { Button, EmptyState, LoadingState, PageHeader, Panel } from '../components/ui'
import DeleteUserDialog from '../components/user/DeleteUserDialog'
import NewUserSheet from '../components/user/NewUserSheet'
import ResetPasswordDialog from '../components/user/ResetPasswordDialog'
import UserCards from '../components/user/UserCards'
import UserDetailsSheet from '../components/user/UserDetailsSheet'
import UserFilters, { DEFAULT_VIEW } from '../components/user/UserFilters'
import { creatableRoles, filterUsers, sortUsers, tenantLabels, userId } from '../components/user/users'
import { useAuth } from '../hooks/useAuth.jsx'
import { maskBrand } from '../utils/brand'
import { apiFetch, readApiError } from '../utils_api'
import { notify } from '../utils_notify'
import { useTranslation } from '../localization/useTranslation'
import { useActionTranslation } from '../localization/useActionTranslation'
import { adminApiDetail } from '../localization/adminEntityCopy'

const JSON_HEADERS = { 'Content-Type': 'application/json' }

export default function UserManagement() {
  const t = useTranslation()
  const actionT = useActionTranslation()
  const { user: viewer, hasRole } = useAuth()
  const isRoot = hasRole('root')
  const [users, setUsers] = useState([])
  const [tenants, setTenants] = useState([])
  const [phase, setPhase] = useState('loading')
  const [loadError, setLoadError] = useState(null)
  const [refreshing, setRefreshing] = useState(false)
  const [view, setView] = useState(DEFAULT_VIEW)
  const [selectedId, setSelectedId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [resetTarget, setResetTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [focusId, setFocusId] = useState(null)
  const [formKey, setFormKey] = useState(0)
  const loadedRef = useRef(false)
  const createButton = useRef(null)

  const loadUsers = useCallback(async () => {
    setRefreshing(true)
    try {
      const res = await apiFetch('/auth/users')
      if (!res.ok) throw await readApiError(res, actionT('adminUi.userLoadFailed'))
      setUsers(await res.json())
      loadedRef.current = true
      setPhase('ready')
    } catch (error) {
      if (loadedRef.current) {
        notify({ title: actionT('adminUi.usersNotRefreshed'), message: adminApiDetail(actionT, error), variant: 'error' })
      } else {
        setLoadError(error)
        setPhase('failed')
      }
    } finally {
      setRefreshing(false)
    }
  }, [actionT])

  useEffect(() => {
    loadUsers()
  }, [loadUsers])

  useEffect(() => {
    let cancelled = false
    const fetchTenants = async () => {
      if (!isRoot) {
        setTenants([])
        return
      }
      try {
        const res = await apiFetch('/tenants/')
        if (!res.ok) return
        const data = await res.json()
        if (!cancelled) setTenants(data || [])
      } catch {
        // Without the list, root can still create users in their own tenant.
      }
    }
    fetchTenants()
    return () => {
      cancelled = true
    }
  }, [isRoot])

  // Runs after the deleted card is gone; the closing sheet's own focus return points at that removed card.
  useEffect(() => {
    if (!focusId) return
    const target = focusId === 'create' ? createButton.current : document.querySelector(`[data-user-id="${CSS.escape(focusId)}"]`)
    target?.focus()
    setFocusId(null)
  }, [focusId, users])

  const shown = useMemo(() => sortUsers(filterUsers(users, view), view.sort), [users, view])
  const tenantNames = useMemo(() => (isRoot ? tenantLabels(tenants) : undefined), [isRoot, tenants])
  const selected = users.find((user) => userId(user) === selectedId) ?? null

  const saveUser = async (changes) => {
    const id = selectedId
    const res = await apiFetch(`/auth/users/${id}`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(changes) })
    if (!res.ok) throw await readApiError(res, actionT('adminUi.userSaveFailed'))
    const updated = await res.json()
    setUsers((current) => current.map((item) => (userId(item) === id ? updated : item)))
    setSelectedId(null)
    notify({ title: t('adminUi.changesSaved'), message: maskBrand(updated.email), variant: 'success' })
  }

  const createUser = async (form) => {
    const payload = { name: form.name.trim(), email: form.email.trim(), password: form.password, role: form.role, enabled: form.enabled }
    if (isRoot) {
      const tenantId = form.tenant_id.trim()
      if (tenantId) payload.tenant_id = tenantId
    } else {
      const ownTenant = (viewer?.tenant_id || '').trim()
      if (!ownTenant) throw new Error(t('adminUi.accountWithoutTenant'))
      payload.tenant_id = ownTenant
    }
    const res = await apiFetch('/auth/users', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) })
    if (!res.ok) throw await readApiError(res, actionT('adminUi.userCreateFailed'))
    setCreating(false)
    notify({ title: t('adminUi.userCreated'), message: maskBrand(payload.email), variant: 'success' })
    loadUsers()
  }

  const resetPassword = async (password) => {
    const res = await apiFetch(`/auth/users/${userId(resetTarget)}/reset-password`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ new_password: password }),
    })
    if (!res.ok) throw await readApiError(res, actionT('adminUi.passwordResetFailed'))
    notify({ title: t('adminUi.passwordReset'), message: t('adminUi.signsInWithTheNewPassword', { value1: maskBrand(resetTarget.email) }), variant: 'success' })
    setResetTarget(null)
  }

  const deleteUser = async () => {
    const user = deleteTarget
    const id = userId(user)
    setDeleteTarget(null)
    try {
      const res = await apiFetch(`/auth/users/${id}`, { method: 'DELETE' })
      if (!res.ok) throw await readApiError(res, actionT('adminUi.userDeleteFailed'))
      const index = shown.findIndex((item) => userId(item) === id)
      const neighbour = shown[index + 1] ?? shown[index - 1]
      setUsers((current) => current.filter((item) => userId(item) !== id))
      setSelectedId(null)
      setFocusId(neighbour ? userId(neighbour) : 'create')
      notify({ title: t('adminUi.userDeleted'), message: maskBrand(user.email), variant: 'success' })
    } catch (error) {
      notify({ title: t('adminUi.userNotDeleted'), message: adminApiDetail(t, error), variant: 'error' })
    }
  }

  const openCreate = () => {
    setFormKey((key) => key + 1)
    setCreating(true)
  }

  const openReset = (user) => {
    setFormKey((key) => key + 1)
    setResetTarget(user)
  }

  const retry = () => {
    setPhase('loading')
    loadUsers()
  }

  return (
    <div className="min-h-screen bg-canvas">
      <PageHeader
        className="bg-paper"
        title={t('adminUi.users')}
        description={t('adminUi.manageUsersAndTheirAccessRights')}
        toolbar={
          <>
            <Button ref={createButton} onClick={openCreate}>
              <Plus aria-hidden="true" />
              {t('adminUi.createUser')}
            </Button>
            <Button variant="secondary" onClick={loadUsers} disabled={refreshing}>
              <RefreshCw aria-hidden="true" className={refreshing ? 'animate-spin motion-reduce:animate-none' : undefined} />
              {t('adminUi.refresh')}
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-3 px-4 py-6 sm:px-8">
        {phase === 'loading' ? (
          <Panel flush>
            <LoadingState label={t('adminUi.loadingUsers')} />
          </Panel>
        ) : phase === 'failed' ? (
          <Panel flush>
            <EmptyState
              icon={AlertTriangle}
              title={t('adminUi.usersDidnTLoad')}
              description={adminApiDetail(t, loadError)}
              action={
                <Button variant="secondary" onClick={retry}>
                  {t('adminUi.tryAgain')}
                </Button>
              }
            />
          </Panel>
        ) : users.length === 0 ? (
          <Panel flush>
            <EmptyState icon={Users} title={t('adminUi.noUsersYet')} description={t('adminUi.addTheFirstOneWithCreateUser')} />
          </Panel>
        ) : (
          <>
            <UserFilters value={view} onChange={setView} tenants={isRoot ? tenants : null} />
            {shown.length === 0 ? (
              <Panel flush>
                <EmptyState
                  icon={Search}
                  title={t('adminUi.noUsersMatch')}
                  description={t('adminUi.tryAnotherNameEmailOrIdOr')}
                  action={
                    <Button variant="secondary" onClick={() => setView(DEFAULT_VIEW)}>
                      {t('adminUi.clearSearchAndFilters')}
                    </Button>
                  }
                />
              </Panel>
            ) : (
              <UserCards users={shown} viewer={viewer} tenantNames={tenantNames} selectedId={selectedId} onOpen={(user) => setSelectedId(userId(user))} />
            )}
          </>
        )}
      </div>

      <UserDetailsSheet
        key={`details-${selectedId ?? 'none'}`}
        user={selected}
        viewer={viewer}
        isRoot={isRoot}
        tenants={tenants}
        onClose={() => setSelectedId(null)}
        onSave={saveUser}
        onResetPassword={openReset}
        onDelete={setDeleteTarget}
      />
      <NewUserSheet
        key={`new-${formKey}`}
        open={creating}
        onClose={() => setCreating(false)}
        roles={creatableRoles(viewer?.role)}
        isRoot={isRoot}
        tenants={tenants}
        ownTenant={viewer?.tenant_id}
        onCreate={createUser}
      />
      <ResetPasswordDialog key={`reset-${formKey}`} user={resetTarget} onClose={() => setResetTarget(null)} onReset={resetPassword} />
      <DeleteUserDialog user={deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={deleteUser} />
    </div>
  )
}
