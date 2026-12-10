import { useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import AuthError from '../components/AuthError'
import AuthLayout from '../components/AuthLayout'
import { Button, Field, Input, Panel } from '../components/ui'
import { useTranslation } from '../localization/useTranslation'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const t = useTranslation()

  const handleSubmit = async (event) => {
    event.preventDefault()
    setLoading(true)
    setError(false)
    try {
      await axios.post('/api/auth/forgot-password', { email })
      setSubmitted(true)
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout>
      <Panel title={t(submitted ? 'auth.checkEmail' : 'auth.resetPassword')} className="w-full max-w-md">
        {submitted ? (
          <p className="text-sm text-graphite">{t('auth.resetLinkSent', { email })}</p>
        ) : (
          <>
            {error && <AuthError message={t('auth.resetEmailFailed')} />}
            <p className="mb-4 text-sm text-graphite">{t('auth.resetInstructions')}</p>
            <form onSubmit={handleSubmit} className="space-y-4">
              <Field label={t('auth.email')}>
                <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <Button type="submit" className="w-full" disabled={loading}>{t(loading ? 'auth.sending' : 'auth.sendResetLink')}</Button>
            </form>
          </>
        )}
        <div className="mt-4 text-center">
          <Link to="/login" className="text-sm text-info underline-offset-2 hover:underline">{t('auth.backToLogin')}</Link>
        </div>
      </Panel>
    </AuthLayout>
  )
}
