import { useState } from 'react'
import { Button, Checkbox, Field, Input, PasswordInput, Select, Sheet } from '../ui'
import AccessChoice from './AccessChoice'
import { newUserProblems, tenantLabels } from './users'
import { useTranslation } from '../../localization/useTranslation'
import { adminApiDetail } from '../../localization/adminEntityCopy'

const blank = (roles) => ({
  name: '',
  email: '',
  tenant_id: '',
  role: roles.includes('viewer') ? 'viewer' : roles[0] ?? '',
  enabled: true,
  password: '',
  confirm: '',
})

export default function NewUserSheet({ open, onClose, roles, isRoot, tenants, ownTenant, onCreate }) {
  const t = useTranslation()
  const [form, setForm] = useState(() => blank(roles))
  const [problems, setProblems] = useState({})
  const [failure, setFailure] = useState(null)
  const [saving, setSaving] = useState(false)
  const labels = tenantLabels(tenants)
  const ownLabel = labels[ownTenant]

  const edit = (field) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value
    setForm((current) => ({ ...current, [field]: value }))
  }

  const submit = async (event) => {
    const fields = event.currentTarget.elements
    const found = newUserProblems(form)
    setProblems(found)
    const first = Object.keys(found)[0]
    if (first) {
      fields.namedItem(first)?.focus()
      return
    }
    setSaving(true)
    setFailure(null)
    try {
      await onCreate(form)
    } catch (error) {
      // The create endpoint answers 409 only when the email is already taken.
      if (error.status === 409) {
        setProblems({ email: 'adminUi.userEmailAlreadyRegistered' })
        fields.namedItem('email')?.focus()
      } else {
        setFailure(error)
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('adminUi.createUser')}
      description={t('adminUi.theySignInWithThisEmailAnd')}
      error={failure && adminApiDetail(t, failure)}
      onSubmit={submit}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('adminUi.cancel')}
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? t('adminUi.creating') : t('adminUi.createUser')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-4">
          <h3 className="text-base font-medium text-ink">{t('adminUi.basicInformation')}</h3>
          <Field label={t('adminUi.a2AConfigurations.name')} required error={problems.name && t(problems.name)}>
            <Input name="name" autoComplete="off" placeholder={t('adminUi.forExampleAnnaSmirnova')} value={form.name} onChange={edit('name')} />
          </Field>
          <Field label={t('adminUi.email')} required error={problems.email && t(problems.email)}>
            <Input name="email" type="email" autoComplete="off" placeholder="name@example.com" value={form.email} onChange={edit('email')} />
          </Field>
          {isRoot && (
            <Field label={t('adminUi.tenantManagement.tenant')}>
              <Select name="tenant_id" value={form.tenant_id} onChange={edit('tenant_id')}>
                <option value="">{ownLabel ? t('adminUi.sameAsYours', { ownLabel }) : t('adminUi.newUserSheet.sameAsYours')}</option>
                {tenants
                  .filter((tenant) => tenant.id !== ownTenant)
                  .map((tenant) => (
                    <option key={tenant.id} value={tenant.id}>
                      {labels[tenant.id]}
                    </option>
                  ))}
              </Select>
            </Field>
          )}
        </section>
        <hr className="border-hairline" />
        <AccessChoice roles={roles} value={form.role} onChange={(role) => setForm((current) => ({ ...current, role }))} />
        <Checkbox name="enabled" label={t('adminUi.newUserSheet.active')} description={t('adminUi.inactiveUsersCanTSignIn')} checked={form.enabled} onChange={edit('enabled')} />
        <hr className="border-hairline" />
        <section className="flex flex-col gap-4">
          <h3 className="text-base font-medium text-ink">{t('adminUi.password')}</h3>
          <Field label={t('adminUi.password')} required helper={t('adminUi.passwordHelper')} error={problems.password && t(problems.password)}>
            <PasswordInput name="password" autoComplete="new-password" value={form.password} onChange={edit('password')} />
          </Field>
          <Field label={t('adminUi.confirmPassword')} required error={problems.confirm && t(problems.confirm)}>
            <PasswordInput name="confirm" autoComplete="new-password" value={form.confirm} onChange={edit('confirm')} />
          </Field>
        </section>
      </div>
    </Sheet>
  )
}
