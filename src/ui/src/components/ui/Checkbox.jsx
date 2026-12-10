import { forwardRef, useId } from 'react'

const BOX = 'size-4 shrink-0 cursor-pointer disabled:cursor-not-allowed'

function join(...classes) {
  return classes.filter(Boolean).join(' ')
}

const Checkbox = forwardRef(function Checkbox(
  { label, description, id, className = '', 'aria-describedby': callerDescribedBy, ...props },
  ref,
) {
  const baseId = useId()
  const descriptionId = label && description ? `${baseId}description` : undefined
  const describedBy = join(callerDescribedBy, descriptionId) || undefined

  if (!label) {
    return <input ref={ref} {...props} id={id} type="checkbox" aria-describedby={describedBy} className={join(BOX, className)} />
  }

  const inputId = id || `${baseId}checkbox`
  return (
    <div className={join('grid grid-cols-[auto_1fr] items-start gap-x-2', className)}>
      <input
        ref={ref}
        {...props}
        id={inputId}
        type="checkbox"
        aria-describedby={describedBy}
        className={join(BOX, 'peer mt-0.5')}
      />
      <label
        htmlFor={inputId}
        className="cursor-pointer text-sm font-medium text-ink peer-disabled:cursor-not-allowed peer-disabled:text-ash"
      >
        {label}
      </label>
      {descriptionId && (
        <p id={descriptionId} className="col-start-2 mt-0.5 text-xs text-ash">
          {description}
        </p>
      )}
    </div>
  )
})

export default Checkbox
