import { useState } from 'react'
import { maskBrand } from '../../utils/brand'
import { Button, Dialog, Field, Input } from '../ui'
import { passwordProblem } from './users'
import { useTranslation } from '../../localization/useTranslation'
import { adminApiDetail } from '../../localization/adminEntityCopy'

export default function ResetPasswordDialog({ user, onClose, onReset }) {
  const t = useTranslation()
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState(null)
  const [failure, setFailure] = useState(null)
  const [saving, setSaving] = useState(false)

  const submit = async (event) => {
    const found = passwordProblem(password)
    setProblem(found)
    if (found) {
      event.currentTarget.elements.namedItem('new_password')?.focus()
      return
    }
    setSaving(true)
    setFailure(null)
    try {
      await onReset(password)
    } catch (error) {
      setFailure(error)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={Boolean(user)}
      onClose={onClose}
      title={t('adminUi.resetPassword')}
      description={user ? t('adminUi.signsInWithTheNewPassword', { value1: maskBrand(user.email) }) : undefined}
      error={failure && adminApiDetail(t, failure)}
      onSubmit={submit}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('adminUi.cancel')}
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? t('adminUi.resetting') : t('adminUi.resetPassword')}
          </Button>
        </>
      }
    >
      <Field label={t('adminUi.newPassword')} helper={t('adminUi.passwordHelper')} error={problem && t(problem)}>
        <Input
          name="new_password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </Field>
    </Dialog>
  )
}
