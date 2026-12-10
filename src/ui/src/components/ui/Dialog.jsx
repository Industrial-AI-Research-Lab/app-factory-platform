import * as RadixDialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { forwardRef, useRef } from 'react'
import Button from './Button'
import { useTranslation } from '../../localization/useTranslation'

// `:disabled`, not `[disabled]`: a control inside a disabled fieldset has no attribute of its own and can't take focus.
const FIELD = 'input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)'

function Layer({ open, onClose, children }) {
  return (
    <RadixDialog.Root open={open} onOpenChange={(next) => !next && onClose?.()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-scrim/20" />
        {children}
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

// Radix's Portal and Presence hand their child a ref, so it has to reach the dialog's own element.
const Content = forwardRef(function Content({ description, className = '', onOpenAutoFocus, ...props }, ref) {
  const openerRef = useRef(null)
  const rememberOpener = (event) => {
    const active = document.activeElement
    // Opened from a menu item: the menu is gone by the time the dialog closes, so return to its button.
    const menu = active?.closest?.('[role="menu"]')
    openerRef.current = (menu?.id && document.querySelector(`[aria-controls="${menu.id}"]`)) || active
    onOpenAutoFocus?.(event)
  }
  // Radix returns focus only to a Dialog.Trigger; callers open these from their own buttons.
  const returnToOpener = (event) => {
    event.preventDefault()
    openerRef.current?.focus?.()
  }

  return (
    <RadixDialog.Content
      ref={ref}
      aria-modal="true"
      {...(description ? {} : { 'aria-describedby': undefined })}
      onOpenAutoFocus={rememberOpener}
      onCloseAutoFocus={returnToOpener}
      className={`fixed z-50 bg-paper shadow-2xl focus:outline-none ${className}`}
      {...props}
    />
  )
})

function FormError({ className, children }) {
  return (
    <p role="alert" className={`rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger ${className}`}>
      {children}
    </p>
  )
}

function Frame({ onSubmit, className, children }) {
  if (!onSubmit) return <div className={className}>{children}</div>
  const submit = (event) => {
    event.preventDefault()
    onSubmit(event)
  }
  return (
    <form className={className} noValidate onSubmit={submit}>
      {children}
    </form>
  )
}

export default function Dialog({ open, onClose, title, description, error, actions, onSubmit, children }) {
  return (
    <Layer open={open} onClose={onClose}>
      <Content
        description={description}
        className="left-1/2 top-1/2 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg"
      >
        <Frame onSubmit={onSubmit}>
          <div className="p-5">
            <RadixDialog.Title className="text-base font-medium text-ink">{title}</RadixDialog.Title>
            {description && (
              <RadixDialog.Description className="mt-1 whitespace-pre-wrap text-sm text-ash">{description}</RadixDialog.Description>
            )}
            {error && <FormError className="mt-4">{error}</FormError>}
            {children && <div className="mt-4">{children}</div>}
          </div>
          {actions && <div className="flex flex-wrap items-center justify-end gap-3 px-5 pb-5">{actions}</div>}
        </Frame>
      </Content>
    </Layer>
  )
}

export function Sheet({ open, onClose, title, description, error, actions, onSubmit, children }) {
  const t = useTranslation()
  const bodyRef = useRef(null)
  const focusFirstField = (event) => {
    const field = bodyRef.current?.querySelector(FIELD)
    if (!field) return
    event.preventDefault()
    field.focus()
  }

  return (
    <Layer open={open} onClose={onClose}>
      <Content
        description={description}
        onOpenAutoFocus={focusFirstField}
        className="inset-y-0 right-0 flex w-full max-w-[672px] flex-col min-[672px]:rounded-l-lg"
      >
        <div className="flex items-start justify-between gap-4 border-b border-hairline px-5 py-4">
          <div className="min-w-0">
            <RadixDialog.Title className="text-base font-medium text-ink">{title}</RadixDialog.Title>
            {description && <RadixDialog.Description className="mt-0.5 text-sm text-ash">{description}</RadixDialog.Description>}
          </div>
          <RadixDialog.Close asChild>
            <Button variant="ghost" size="sm" aria-label={t('projectsUi.shared.close')} className="-mr-1.5 w-[30px] px-0">
              <X aria-hidden="true" />
            </Button>
          </RadixDialog.Close>
        </div>
        <Frame onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto p-5">
            {error && <FormError className="mb-4">{error}</FormError>}
            {children}
          </div>
          {actions && (
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-hairline px-5 py-4">{actions}</div>
          )}
        </Frame>
      </Content>
    </Layer>
  )
}
