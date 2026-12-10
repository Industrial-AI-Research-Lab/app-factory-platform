import { ChevronRight, Mail, Shield } from 'lucide-react'
import { maskBrand } from '../../utils/brand'
import { Badge } from '../ui'
import { addedOn, lastSignIn, roleLabel, roleTone, userId } from './users'
import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'

// A neutral badge is Mist Soft like a hovered or open card, so on one it steps up to Mist to keep its pill.
const ON_FILLED_CARD = 'group-hover:bg-mist group-aria-[current=true]:bg-mist'

export function RoleBadge({ role }) {
  const t = useTranslation()
  const tone = roleTone(role)
  return (
    <Badge tone={tone} className={tone === 'neutral' ? ON_FILLED_CARD : undefined}>
      <Shield aria-hidden="true" />
      {roleLabel(role, t)}
    </Badge>
  )
}

// `stack` puts each part on its own line below 640px instead of cutting the line short, where the time would be lost.
export function Meta({ parts, className = '', stack = false }) {
  return (
    <span className={[stack ? 'flex flex-col sm:block sm:truncate' : '', className].filter(Boolean).join(' ')}>
      {parts.filter(Boolean).map((part, index) => (
        <span key={index} className={stack ? 'truncate sm:whitespace-normal' : undefined}>
          {index > 0 && (
            <span aria-hidden="true" className={stack ? 'mx-1.5 hidden sm:inline' : 'mx-1.5'}>
              ·
            </span>
          )}
          {part}
        </span>
      ))}
    </span>
  )
}

export default function UserCards({ users, viewer, tenantNames, selectedId, onOpen }) {
  const t = useTranslation()
  const { formatDate } = useLocaleFormat()
  return (
    <ul className="flex flex-col gap-3">
      {users.map((user) => {
        const id = userId(user)
        const name = maskBrand(user.name)
        const email = maskBrand(user.email)
        const tenant = tenantNames && maskBrand(tenantNames[user.tenant_id] ?? user.tenant_id ?? '')
        const selected = id === selectedId

        return (
          <li key={id}>
            <button
              type="button"
              data-user-id={id}
              aria-current={selected ? 'true' : undefined}
              onClick={() => onOpen(user)}
              className={`group flex w-full items-start gap-4 rounded-lg border border-hairline p-5 text-left transition-colors hover:bg-mist-soft ${
                selected ? 'bg-mist-soft' : 'bg-paper'
              }`}
            >
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 truncate text-base font-medium text-ink" title={name}>
                    {name}
                  </span>
                  <RoleBadge role={user.role} />
                  {user.enabled === false && <Badge className={ON_FILLED_CARD}>{t('adminUi.inactive')}</Badge>}
                  {id === viewer?.user_id && <Badge className={ON_FILLED_CARD}>{t('adminUi.you')}</Badge>}
                </span>
                <span className="mt-1.5 flex min-w-0 items-center gap-2 text-sm text-ash">
                  <Mail aria-hidden="true" className="size-4 shrink-0" />
                  <span className="truncate" title={email}>
                    {email}
                  </span>
                </span>
                <Meta
                  stack
                  className="mt-2 text-xs text-ash tabular-nums"
                  parts={[tenant && <span title={tenant}>{tenant}</span>, addedOn(user, t, formatDate), lastSignIn(user, t, formatDate)]}
                />
              </span>
              <ChevronRight aria-hidden="true" className="mt-1 size-4 shrink-0 text-ash transition-colors group-hover:text-ink" />
            </button>
          </li>
        )
      })}
    </ul>
  )
}
