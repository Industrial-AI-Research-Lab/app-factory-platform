export default function EmptyState({ icon: Icon, title, description, action, className = '', ...props }) {
  return (
    <div className={['flex flex-col items-center px-6 py-12 text-center', className].filter(Boolean).join(' ')} {...props}>
      {Icon && <Icon aria-hidden="true" className="mb-3 size-8 text-ash" />}
      <p className="text-base font-medium text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-ash">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
