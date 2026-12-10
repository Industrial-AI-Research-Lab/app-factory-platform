import { Children, cloneElement, useId, useState } from 'react'
import { ChevronDown, Eye, EyeOff, Search } from 'lucide-react'
import { useTranslation } from '../../localization/useTranslation'

const CONTROL =
  'border border-control-line bg-paper text-ink placeholder:text-ash ' +
  'aria-[invalid=true]:border-danger disabled:cursor-not-allowed disabled:bg-mist-soft disabled:text-ash'
const FIELD = 'w-full rounded-lg px-3 text-sm'
const SELECT_SIZES = {
  md: `${FIELD} h-10 pr-9`,
  sm: 'h-[30px] w-auto rounded pl-2 pr-7 text-xs',
}
const CHEVRON_SIZES = { md: 'right-3 size-4', sm: 'right-2 size-3.5' }

function join(...classes) {
  return classes.filter(Boolean).join(' ')
}

export function Input({ className = '', ...props }) {
  return <input className={join(CONTROL, FIELD, 'h-10', className)} {...props} />
}

// `className` sizes the wrapper; everything else, including the id and aria links Field adds, reaches the input.
export function SearchInput({ className = '', ...props }) {
  return (
    <div className={join('relative', className)}>
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ash" />
      <input type="search" className={join(CONTROL, FIELD, 'h-10 pl-9')} {...props} />
    </div>
  )
}

export function PasswordInput({ className = '', disabled, ...props }) {
  const t = useTranslation()
  const [shown, setShown] = useState(false)
  return (
    <div className={join('relative', className)}>
      <input type={shown ? 'text' : 'password'} disabled={disabled} className={join(CONTROL, FIELD, 'h-10 pr-10')} {...props} />
      <button
        type="button"
        aria-label={t('projectsUi.auth.showPassword')}
        aria-pressed={shown}
        disabled={disabled}
        onClick={() => setShown((value) => !value)}
        className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded text-ash transition-colors hover:bg-mist-soft hover:text-ink disabled:pointer-events-none"
      >
        {shown ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
      </button>
    </div>
  )
}

// The browser's arrow can't be coloured or inset, so the select hides it and draws its own; as with SearchInput, `className` sizes the wrapper.
export function Select({ size = 'md', className = '', ...props }) {
  const fit = SELECT_SIZES[size] ? size : 'md'
  return (
    <div className={join('relative', fit === 'sm' && 'inline-block', className)}>
      <select className={join(CONTROL, SELECT_SIZES[fit], 'appearance-none')} {...props} />
      <ChevronDown aria-hidden="true" className={join('pointer-events-none absolute top-1/2 -translate-y-1/2 text-ash', CHEVRON_SIZES[fit])} />
    </div>
  )
}

export function Textarea({ className = '', ...props }) {
  return <textarea className={join(CONTROL, FIELD, 'min-h-20 py-2', className)} {...props} />
}

const LABEL_SIZES = { md: 'text-sm font-medium text-ink', sm: 'text-xs text-ash' }

export default function Field({ label, helper, error, required = false, size = 'md', className = '', children }) {
  const baseId = useId()
  const control = Children.only(children)
  const controlId = control.props.id || `${baseId}control`
  const noteId = `${baseId}note`
  const note = error || helper
  const describedBy = join(control.props['aria-describedby'], note && noteId) || undefined

  return (
    <div className={join('flex flex-col gap-1.5', className)}>
      <label htmlFor={controlId} className={LABEL_SIZES[size] ?? LABEL_SIZES.md}>
        {label}
        {required && <span aria-hidden="true" className="text-ash"> *</span>}
      </label>
      {cloneElement(control, {
        id: controlId,
        'aria-describedby': describedBy,
        ...(required ? { 'aria-required': true } : {}),
        ...(error ? { 'aria-invalid': true } : {}),
      })}
      {note && (
        <p id={noteId} className={join('text-xs', error ? 'text-danger' : 'text-ash')}>
          {note}
        </p>
      )}
    </div>
  )
}
