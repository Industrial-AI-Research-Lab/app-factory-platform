import { useId } from 'react'

export default function Panel({ title, description, actions, flush = false, className = '', children, ...props }) {
  const titleId = useId()
  const hasHeader = Boolean(title || description || actions)

  return (
    <section
      aria-labelledby={title ? titleId : undefined}
      className={['rounded-lg border border-hairline bg-paper', className].filter(Boolean).join(' ')}
      {...props}
    >
      {hasHeader && (
        <header className="flex items-start justify-between gap-4 border-b border-hairline px-5 py-4">
          <div className="min-w-0">
            {title && (
              <h2 id={titleId} className="text-base font-medium text-ink">
                {title}
              </h2>
            )}
            {description && <p className="mt-0.5 text-xs text-ash">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={flush ? undefined : 'p-5'}>{children}</div>
    </section>
  )
}
