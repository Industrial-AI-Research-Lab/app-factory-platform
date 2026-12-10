import { useState } from 'react'
import { KeyRound, Lock, Trash2 } from 'lucide-react'
import { maskBrand } from '../../utils/brand'
import { Button, Checkbox, Field, Input, Select, Sheet } from '../ui'
import AccessChoice from './AccessChoice'
import { Meta } from './UserCards'
import { ROLES, addedOn, assignableRoles, canManage, detailsProblems, lastSignIn, tenantLabels, userChanges, userId } from './users'
import { useTranslation } from '../../localization/useTranslation'
import { adminApiDetail } from '../../localization/adminEntityCopy'
import { useLocaleFormat } from '../../localization/useLocaleFormat'

function LockedInput(props) {
  return (
    <div className="relative">
      <Input {...props} disabled readOnly className="pr-9" />
      <Lock aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ash" />
    </div>
  )
}

const formOf = (user) => ({ name: user.name ?? '', role: user.role, tenant_id: user.tenant_id ?? '', enabled: user.enabled !== false })

export default function UserDetailsSheet({ user, viewer, isRoot, tenants, onClose, onSave, onResetPassword, onDelete }) {
  const t = useTranslation()
  const { formatDate } = useLocaleFormat()
  const [form, setForm] = useState(() => user && formOf(user))
  const [problems, setProblems] = useState({})
  const [failure, setFailure] = useState(null)
  const [saving, setSaving] = useState(false)

  if (!user) return <Sheet open={false} onClose={onClose} title={t('adminUi.userDetails')} />

  const id = userId(user)
  const isSelf = id === viewer?.user_id
  const manageable = canManage(viewer?.role, user.role)
  const changes = userChanges(user, form)
  const dirty = Object.keys(changes).length > 0
  const labels = tenantLabels(tenants)
  const tenantIds = tenants.map((tenant) => tenant.id)
  const tenantOptions = !user.tenant_id || tenantIds.includes(user.tenant_id) ? tenantIds : [user.tenant_id, ...tenantIds]

  const edit = (field) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value
    setForm((current) => ({ ...current, [field]: value }))
  }

  const submit = async (event) => {
    const found = detailsProblems(form)
    setProblems(found)
    if (found.name) {
      event.currentTarget.elements.namedItem('name')?.focus()
      return
    }
    setSaving(true)
    setFailure(null)
    try {
      await onSave(changes)
    } catch (error) {
      setFailure(error)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('adminUi.userDetails')}
      description={t('adminUi.viewAndEditThisUserSDetails')}
      error={failure && adminApiDetail(t, failure)}
      onSubmit={manageable ? submit : undefined}
      actions={
        manageable ? (
          <>
            <div className="mr-auto flex flex-wrap gap-3">
              {!isSelf && (
                <Button variant="danger" onClick={() => onDelete(user)}>
                  <Trash2 aria-hidden="true" />
                  {t('adminUi.delete')}
                </Button>
              )}
              <Button variant="secondary" onClick={() => onResetPassword(user)}>
                <KeyRound aria-hidden="true" />
                {t('adminUi.resetPassword')}
              </Button>
            </div>
            <Button variant="secondary" onClick={onClose}>
              {t('adminUi.close')}
            </Button>
            <Button type="submit" disabled={!dirty || saving}>
              {saving ? t('adminUi.mcpServerSettingsModal.saving') : t('adminUi.saveChanges')}
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            {t('adminUi.close')}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-4">
          <h3 className="text-base font-medium text-ink">{t('adminUi.basicInformation')}</h3>
          {!manageable && <p className="text-sm text-ash">{t('adminUi.theirRoleIsAboveYoursSoYou')}</p>}
          <Field label={t('adminUi.a2AConfigurations.name')} required={manageable} error={problems.name && t(problems.name)}>
            <Input name="name" autoComplete="off" value={maskBrand(form.name)} onChange={edit('name')} disabled={!manageable} />
          </Field>
          <Field label={t('adminUi.email')} helper={t('adminUi.lockedSignInEmail')}>
            <LockedInput name="email" value={maskBrand(user.email)} />
          </Field>
          {isRoot && manageable ? (
            <Field label={t('adminUi.tenantManagement.tenant')}>
              <Select name="tenant_id" value={form.tenant_id} onChange={edit('tenant_id')}>
                {!user.tenant_id && <option value="">{t('adminUi.noTenant')}</option>}
                {tenantOptions.map((tenantId) => (
                  <option key={tenantId} value={tenantId}>
                    {labels[tenantId] ?? tenantId}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <Field label={t('adminUi.tenantManagement.tenant')} helper={isRoot ? undefined : t('adminUi.onlyRootMovesUser')}>
              <Input name="tenant_id" value={user.tenant_id ?? ''} disabled readOnly />
            </Field>
          )}
          <p className="text-xs text-ash tabular-nums">
            <Meta
              parts={[
                addedOn(user, t, formatDate),
                lastSignIn(user, t, formatDate),
                <>
                  {t('adminUi.identifier')} <span className="font-mono">{id}</span>
                </>,
              ]}
            />
          </p>
        </section>
        <hr className="border-hairline" />
        <AccessChoice
          roles={manageable ? assignableRoles(viewer?.role) : ROLES}
          value={form.role}
          onChange={(role) => setForm((current) => ({ ...current, role }))}
          disabled={!manageable || isSelf}
          note={isSelf ? t('adminUi.lockedOwnAccess') : undefined}
        />
        <Checkbox
          name="enabled"
          label={t('adminUi.newUserSheet.active')}
          description={t('adminUi.inactiveUsersCanTSignIn')}
          checked={form.enabled}
          onChange={edit('enabled')}
          disabled={!manageable || isSelf}
        />
      </div>
    </Sheet>
  )
}
