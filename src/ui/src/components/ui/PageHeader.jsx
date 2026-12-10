export default function PageHeader({ title, status, description, actions, toolbar, className = '', ...props }) {
  const header = (
    <header className={['border-b border-hairline px-4 py-6 sm:px-8', className].filter(Boolean).join(' ')} {...props}>
      <div className="grid grid-cols-1 gap-x-6 gap-y-3 xl:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-2xl font-semibold leading-8 text-ink">{title}</h1>
            {status}
          </div>
          {description && (
            <p className="mt-1 max-w-3xl truncate text-sm text-ash" title={typeof description === 'string' ? description : undefined}>
              {description}
            </p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-start gap-2 xl:justify-end">{actions}</div>}
      </div>
    </header>
  )
  if (!toolbar) return header
  return (
    <>
      {header}
      <div className={['flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-4 py-4 sm:px-8', className].filter(Boolean).join(' ')}>
        {toolbar}
      </div>
    </>
  )
}
