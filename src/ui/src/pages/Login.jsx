import { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { Loader2, LogIn } from 'lucide-react'
import AuthError from '../components/AuthError'
import AuthLayout from '../components/AuthLayout'
import { AuthProfileGate } from '../components/ProtectedRoute'
import { Button, Field, Input, Panel } from '../components/ui'
import { useAuth } from '../hooks/useAuth.jsx'
import { useTranslation } from '../localization/useTranslation'
import { useErrorMessage } from '../localization/useErrorMessage'
import { PRODUCT_NAME } from '../utils/brand'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [completedSignIn, setCompletedSignIn] = useState(false)
  const { login, logout, isAuthenticated } = useAuth()
  const location = useLocation()
  const t = useTranslation()
  const errorMessage = useErrorMessage()
  const destination = location.state?.from || '/'
  const showResetReceipt = location.state?.passwordReset && !completedSignIn
  const signedIn = isAuthenticated()

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const user = await login(email, password)
      setPassword('')
      if (user) setCompletedSignIn(true)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }

  if (signedIn && !showResetReceipt) return <Navigate to={destination} replace />

  const panel = (
    <AuthLayout>
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-4xl font-bold tracking-tight text-ink">{PRODUCT_NAME}</h1>
          <p className="mt-2 text-sm text-ash">{t('auth.tagline')}</p>
        </div>
        <Panel title={t('auth.signIn')}>
          {showResetReceipt && (
            <p role="status" className="mb-4 rounded-lg border border-success-line bg-success-soft p-3 text-sm text-success">{t('auth.resetSuccess')}</p>
          )}
          {signedIn ? (
            <div className="flex flex-wrap gap-2">
              <Button as={Link} to={destination} replace>{t('auth.continue')}</Button>
              <Button variant="secondary" onClick={logout}>{t('common.signOut')}</Button>
            </div>
          ) : (
            <>
              {error && <AuthError message={errorMessage(error, 'auth.loginFailed')} detail={error.message} />}
              <form onSubmit={handleSubmit} className="space-y-4">
                <Field label={t('auth.email')}>
                  <Input id="email" type="email" required autoFocus autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@appfactory.local" />
                </Field>
                <Field label={t('auth.password')}>
                  <Input id="password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('auth.enterPassword')} />
                </Field>
                <Button type="submit" className="w-full" disabled={loading || !email || !password}>
                  {loading ? <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <LogIn aria-hidden="true" />}
                  {t(loading ? 'auth.signingIn' : 'auth.signIn')}
                </Button>
                <div className="text-center">
                  <Link to="/forgot-password" className="text-sm text-info underline-offset-2 hover:underline">{t('auth.forgotPassword')}</Link>
                </div>
              </form>
            </>
          )}
        </Panel>
        <p className="mt-6 text-center text-xs text-ash">{PRODUCT_NAME} &copy; {new Date().getFullYear()}</p>
      </div>
    </AuthLayout>
  )

  return <AuthProfileGate>{panel}</AuthProfileGate>
}
