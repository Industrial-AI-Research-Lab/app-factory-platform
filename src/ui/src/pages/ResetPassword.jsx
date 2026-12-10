import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import axios from 'axios'
import AuthError from '../components/AuthError'
import AuthLayout from '../components/AuthLayout'
import { Button, Field, Input, Panel } from '../components/ui'
import { useTranslation } from '../localization/useTranslation'
import { useErrorMessage } from '../localization/useErrorMessage'
import { maskBrand } from '../utils/brand'

const MIN_PASSWORD_LENGTH = 8
const MAX_PASSWORD_LENGTH = 128

export function readResetError(response) {
  const data = response?.data
  const detail = data?.detail
  return {
    key: 'auth.resetFailed',
    failure: {
      code: detail?.code ?? data?.code ?? (response?.status === 403 ? 'account_disabled' : undefined),
      params: detail?.params ?? data?.params,
    },
    detail: typeof detail === 'string' ? detail : '',
  }
}

export default function ResetPassword({ initialError = '', initialToken = '' } = {}) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(initialError ? { key: 'auth.resetFailed', detail: initialError } : null)
  const navigate = useNavigate()
  const location = useLocation()
  const token = new URLSearchParams(location.search).get('token') || initialToken
  const t = useTranslation()
  const errorMessage = useErrorMessage()

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (password !== confirmPassword) {
      setError({ key: 'auth.passwordMismatch' })
      return
    }
    const passwordLength = Array.from(password).length
    if (passwordLength < MIN_PASSWORD_LENGTH || passwordLength > MAX_PASSWORD_LENGTH) {
      setError({ key: 'auth.passwordLength' })
      return
    }
    setLoading(true)
    setError(null)
    try {
      await axios.post('/api/auth/reset-password', { token, new_password: password })
      navigate('/login', { state: { passwordReset: true } })
    } catch (err) {
      setError(readResetError(err.response))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout>
      <Panel title={t(token ? 'auth.createPassword' : 'auth.invalidResetLink')} className="w-full max-w-md">
        {!token ? (
          <>
            <p className="mb-4 text-sm text-graphite">{error?.detail ? maskBrand(error.detail) : t('auth.invalidResetDescription')}</p>
            <Link to="/forgot-password" className="text-sm text-info underline-offset-2 hover:underline">{t('auth.requestNewLink')}</Link>
          </>
        ) : (
          <>
            {error && <AuthError message={errorMessage(error.failure, error.key)} detail={error.detail} />}
            <form onSubmit={handleSubmit} className="space-y-4">
              <Field label={t('auth.newPassword')} helper={t('auth.passwordLength')}>
                <Input type="password" required autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
              <Field label={t('auth.confirmPassword')}>
                <Input type="password" required autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
              </Field>
              <Button type="submit" className="w-full" disabled={loading}>{t(loading ? 'auth.resetting' : 'auth.resetPassword')}</Button>
            </form>
          </>
        )}
      </Panel>
    </AuthLayout>
  )
}
