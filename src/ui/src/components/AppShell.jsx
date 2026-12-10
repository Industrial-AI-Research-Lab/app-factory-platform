import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Menu } from 'lucide-react'
import AppSidebar from './AppSidebar'
import { useAuth } from '../hooks/useAuth.jsx'
import { PRODUCT_NAME } from '../utils/brand'
import { useTranslation } from '../localization/useTranslation'
import PreferenceControls, { PreferenceStatus } from './PreferenceControls'
import { Button } from './ui'

export default function AppShell() {
  const { user, hasRole, logout } = useAuth()
  const t = useTranslation()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButton = useRef(null)
  const drawer = useRef(null)

  useEffect(() => {
    setMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!menuOpen) return undefined
    drawer.current?.focus()
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      setMenuOpen(false)
      menuButton.current?.focus()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen])

  const signOut = async () => {
    if (await logout()) navigate('/login', { replace: true })
  }
  const sidebarProps = { user, hasRole, onSignOut: signOut }

  return (
    <div className="h-dvh lg:flex">
      <div className="hidden lg:block lg:shrink-0"><AppSidebar {...sidebarProps} /></div>
      <div className="flex h-full min-w-0 flex-1 flex-col">
        <header className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-1 gap-y-1 border-b border-hairline bg-paper px-2 py-1.5 lg:justify-end lg:gap-x-3 lg:px-8">
          <div className="flex items-center gap-1 lg:hidden">
            <Button
              ref={menuButton}
              variant="ghost"
              className="size-10 px-0"
              onClick={() => setMenuOpen(true)}
              aria-label={t('shell.openNavigation')}
              aria-expanded={menuOpen}
              aria-controls={menuOpen ? 'app-navigation' : undefined}
            >
              <Menu aria-hidden="true" />
            </Button>
            <span className="text-base font-semibold text-ink">{PRODUCT_NAME}</span>
          </div>
          <div className="ml-auto"><PreferenceControls /></div>
          <div className={`basis-full lg:order-first lg:basis-auto ${menuOpen ? 'hidden lg:block' : ''}`}>
            <PreferenceStatus />
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </div>
      </div>
      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-scrim/20" onClick={() => { setMenuOpen(false); menuButton.current?.focus() }} />
          <div id="app-navigation" ref={drawer} tabIndex={-1} className="absolute inset-y-0 left-0 shadow-xl outline-none">
            <AppSidebar {...sidebarProps} showPreferenceStatus />
          </div>
        </div>
      )}
    </div>
  )
}
