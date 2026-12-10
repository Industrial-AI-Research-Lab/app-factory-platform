import { useId } from 'react'
import ChipInput from '../ChipInput'
import { normalizeContractKeyList } from '../../utils/workflow_serializer'
import { issuesForField } from '../../utils/workflow_validation'
import { inputClass } from './inputClass'

export function FieldLabel({ text, hint, htmlFor }) {
  return (
    <div className="relative mb-1 flex items-center gap-1.5">
      <label htmlFor={htmlFor} className="block text-xs font-medium text-ash">{text}</label>
      {hint && (
        <span className="group inline-flex">
          <span
            tabIndex={0}
            className="flex h-3.5 w-3.5 cursor-help items-center justify-center rounded-full border border-hairline text-xs leading-none text-ash hover:border-info hover:text-info/80 focus:outline-none"
          >
            i
          </span>
          <span className="pointer-events-none absolute left-0 right-0 top-full z-50 mt-1 hidden rounded-md border border-hairline bg-mist p-2 text-xs font-normal text-ink shadow-xl group-hover:block group-focus-within:block">
            {hint}
          </span>
        </span>
      )}
    </div>
  )
}

export function FieldErrors({ issues }) {
  if (!issues.length) return null
  return issues.map((issue) => (
    <div
      key={issue.message}
      className="mt-1.5 rounded border border-danger-line bg-danger-soft p-2 text-xs text-danger"
    >
      {issue.short || issue.message}
    </div>
  ))
}

const PHASE_LABEL = {
  key: 'phase_label',
  label: 'Phase Label',
  placeholder: 'e.g. execution',
  hint: 'Stage this node belongs to in run progress.',
}

// A number field keeps 0 (`?? ''`); a text field treats every falsy value as empty.
function inputValue(field, form) {
  return field.type === 'number' ? form[field.key] ?? '' : form[field.key] || ''
}

export function TextFields({ fields, form, onChange, disabled, issues }) {
  const baseId = useId()
  return fields.map((field) => {
    const own = issuesForField(issues, field.key)
    const id = `${baseId}${field.key}`
    return (
      <div key={field.key}>
        <FieldLabel text={field.label} hint={field.hint} htmlFor={id} />
        <input
          id={id}
          type={field.type || 'text'}
          min={field.min}
          max={field.max}
          step={field.type === 'number' ? '1' : undefined}
          value={inputValue(field, form)}
          onChange={(e) => onChange(field.key, e.target.value)}
          disabled={disabled}
          className={inputClass(own)}
          placeholder={field.placeholder}
        />
        <FieldErrors issues={own} />
      </div>
    )
  })
}

export function PhaseLabelField(props) {
  return <TextFields fields={[PHASE_LABEL]} {...props} />
}

export function ContractKeyField({ label, hint, values, onChange, placeholder, disabled, issues }) {
  return (
    <div className="space-y-1">
      <FieldLabel text={label} hint={hint} />
      <ChipInput
        values={normalizeContractKeyList(values)}
        onChange={(next) => onChange(normalizeContractKeyList(next))}
        placeholder={placeholder}
        disabled={disabled}
      />
      <FieldErrors issues={issues} />
    </div>
  )
}
