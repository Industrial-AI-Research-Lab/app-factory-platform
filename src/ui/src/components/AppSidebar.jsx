import { Link, useLocation } from 'react-router-dom'
import {
  Activity, Bot, Building, Building2, ChevronDown, FolderOpen, LogOut, Network, Package, Plug, Settings,
  SlidersHorizontal, User, Users, Workflow, Wrench,
} from 'lucide-react'
import Button from './ui/Button'
import { PRODUCT_NAME, maskBrand } from '../utils/brand'
import { useTranslation } from '../localization/useTranslation'
import { PersonalPreferenceMenu, PreferenceStatus } from './PreferenceControls'

const MAIN_ITEMS = [
  { to: '/projects', label: 'shell.projects', icon: Activity, alsoCurrentUnder: ['/monitor/'] },
  { to: '/workflow-builder', label: 'shell.workflowBuilder', icon: Workflow },
  { to: '/run-configurations', label: 'shell.runConfigurations', icon: SlidersHorizontal },
]

const ADMIN_GROUPS = [
  {
    label: 'shell.configuration',
    items: [
      { to: '/configurations/agents', label: 'shell.agents', icon: Bot },
      { to: '/configurations/a2a', label: 'shell.a2a', icon: Network },
      { to: '/configurations/mcp-tools', label: 'shell.mcp', icon: Plug },
      { to: '/configurations/tools', label: 'shell.tools', icon: Wrench },
    ],
  },
  {
    label: 'shell.access',
    items: [
      { to: '/configurations/tenant-settings', label: 'shell.tenantSettings', icon: Building2 },
      { to: '/configurations/tenant-artifacts', label: 'shell.tenantArtifacts', icon: FolderOpen },
      { to: '/configurations/tenants', label: 'shell.tenant', icon: Building, role: 'root' },
      { to: '/configurations/users', label: 'shell.users', icon: Users },
    ],
  },
  {
    label: 'shell.system',
    items: [
      { to: '/configurations/bundle', label: 'shell.bundle', icon: Package },
      { to: '/settings', label: 'shell.settings', icon: Settings, role: 'root' },
    ],
  },
]

const KNOWN_ROLES = ['root', 'tenant_admin', 'developer', 'viewer']

function isCurrent(pathname, { to, alsoCurrentUnder = [] }) {
  return [to, ...alsoCurrentUnder].some((path) => pathname === path || pathname.startsWith(path.endsWith('/') ? path : `${path}/`))
}

export default function AppSidebar({ user, hasRole, onSignOut, showPreferenceStatus = false }) {
  const { pathname } = useLocation()
  const t = useTranslation()
  const groups = hasRole('tenant_admin')
    ? ADMIN_GROUPS.map((group) => ({ ...group, items: group.items.filter((item) => !item.role || hasRole(item.role)) }))
    : []

  return (
    <aside className="flex h-full w-64 flex-col border-r border-hairline bg-paper">
      <div className="px-5 pb-3 pt-5 text-base font-semibold text-ink">{PRODUCT_NAME}</div>
      <div className="px-3 pb-3">
        <Button as={Link} to="/" className="w-full" aria-current={pathname === '/' ? 'page' : undefined}>
          {t('common.newProject')}
        </Button>
      </div>
      <nav aria-label={t('shell.mainNavigation')} className="flex-1 overflow-y-auto px-3 pb-4">
        <NavList items={MAIN_ITEMS} pathname={pathname} />
        {groups.map((group) => (
          <section key={group.label} className="mt-5">
            <h2 className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-ash">{t(group.label)}</h2>
            <NavList items={group.items} pathname={pathname} />
          </section>
        ))}
      </nav>
      {showPreferenceStatus && <div className="px-4"><PreferenceStatus /></div>}
      {user && (
        <div className="flex items-center gap-3 border-t border-hairline px-4 py-3">
          <PersonalPreferenceMenu trigger={(
            <Button variant="ghost" className="h-auto min-w-0 flex-1 justify-start gap-2 px-1.5 py-1 text-left" aria-label={t('preferences.personal')}>
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-mist text-graphite">
                <User aria-hidden="true" className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{maskBrand(user.name) || user.email}</span>
                <span className="block truncate text-xs text-ash">{KNOWN_ROLES.includes(user.role) ? t(`shell.roles.${user.role}`) : user.role}</span>
              </span>
              <ChevronDown aria-hidden="true" className="text-ash" />
            </Button>
          )} />
          <Button variant="ghost" size="sm" className="size-8 px-0" onClick={onSignOut} aria-label={t('common.signOut')} title={t('common.signOut')}>
            <LogOut aria-hidden="true" />
          </Button>
        </div>
      )}
    </aside>
  )
}

function NavList({ items, pathname }) {
  const t = useTranslation()
  return (
    <ul className="space-y-0.5">
      {items.map(({ icon: Icon, ...item }) => {
        const current = isCurrent(pathname, item)
        return (
          <li key={item.to}>
            <Link
              to={item.to}
              aria-current={current ? 'page' : undefined}
              className={`flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${
                current ? 'bg-mist text-ink' : 'text-graphite hover:bg-mist-soft hover:text-ink'
              }`}
            >
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{t(item.label)}</span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
