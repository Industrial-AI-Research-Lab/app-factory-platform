import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.jsx'
import { useTranslation } from '../localization/useTranslation'
import AuthLayout from './AuthLayout'
import { Button, LoadingState, Panel } from './ui'

export function AuthProfileGate({ children }) {
  const { loading, profileError, retryProfile, logout } = useAuth()
  const t = useTranslation()

  if (loading) {
    return (
      <LoadingState className="min-h-dvh" label={t('auth.loadingProfile')} />
    )
  }

  if (profileError) {
    return (
      <AuthLayout>
        <Panel title={t('auth.profileUnavailable')} className="w-full max-w-md">
          <p className="text-sm text-graphite">{t('auth.profileUnavailableDescription')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={retryProfile}>{t('common.retry')}</Button>
            <Button variant="secondary" onClick={logout}>{t('common.signOut')}</Button>
          </div>
        </Panel>
      </AuthLayout>
    )
  }

  return children
}

export default function ProtectedRoute({ children, requiredRole }) {
  const { isAuthenticated, hasRole } = useAuth()
  const location = useLocation()
  const t = useTranslation()

  let content = children
  if (!isAuthenticated()) {
    content = <Navigate to="/login" state={{ from: location }} replace />
  } else if (requiredRole && !hasRole(requiredRole)) {
    content = (
      <div className="flex min-h-[60vh] items-center justify-center bg-canvas px-4">
        <div className="bg-paper rounded-xl p-8 border border-hairline text-center max-w-sm">
          <h2 className="text-lg font-semibold text-danger mb-2">{t('auth.accessDenied')}</h2>
          <p className="text-ash text-sm">
            {t('auth.requiresRole', { role: t(`shell.roles.${requiredRole}`, { defaultValue: requiredRole }) })}
          </p>
        </div>
      </div>
    )
  }

  return <AuthProfileGate>{content}</AuthProfileGate>
}
