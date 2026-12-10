import { forwardRef } from 'react'

const BASE =
  'inline-flex shrink-0 items-center justify-center whitespace-nowrap font-medium transition-colors [&>svg]:shrink-0 ' +
  'disabled:cursor-not-allowed disabled:border-transparent disabled:bg-mist disabled:text-ash'

const VARIANTS = {
  primary: 'bg-action text-action-fg hover:bg-action-hover',
  secondary: 'border border-control-line bg-paper text-ink hover:bg-mist-soft',
  ghost: 'text-ink hover:bg-mist-soft',
  danger: 'border border-control-line bg-paper text-danger hover:bg-danger-soft',
  'danger-solid': 'bg-danger-fill text-danger-fg hover:bg-danger-fill-hover',
}

const SIZES = {
  md: 'h-9 gap-2 rounded-lg px-4 text-sm [&>svg]:size-4',
  sm: 'h-[30px] gap-1.5 rounded px-3 text-xs [&>svg]:size-3.5',
}

const Button = forwardRef(function Button({ as: Element = 'button', variant = 'primary', size = 'md', type = 'button', className = '', ...props }, ref) {
  const classes = [BASE, VARIANTS[variant] ?? VARIANTS.primary, SIZES[size] ?? SIZES.md, className]
  const buttonType = Element === 'button' ? { type } : {}
  return <Element ref={ref} {...buttonType} className={classes.filter(Boolean).join(' ')} {...props} />
})

export default Button
