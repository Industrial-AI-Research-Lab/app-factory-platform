import { roleLabel, roleNote } from './users'
import { useTranslation } from '../../localization/useTranslation'

// `roles` come lowest first, as users.js lists them; the Figma shows the most powerful role on top.
export default function AccessChoice({ roles, value, onChange, disabled = false, note }) {
  const t = useTranslation()
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="text-base font-medium text-ink">{t('adminUi.access')}</legend>
      {note && <p className="mt-1 text-xs text-ash">{note}</p>}
      <div className="mt-3 flex flex-col gap-2">
        {[...roles].reverse().map((role) => {
          const checked = value === role
          return (
            <label
              key={role}
              className={`flex items-start gap-3 rounded-lg border p-4 transition-colors ${checked ? 'border-ink bg-mist-soft' : 'border-hairline'} ${
                disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-mist-soft'
              }`}
            >
              <input type="radio" name="role" value={role} checked={checked} onChange={() => onChange(role)} className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink">{roleLabel(role, t)}</span>
                <span className="mt-0.5 block text-xs text-ash">{roleNote(role, t)}</span>
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
