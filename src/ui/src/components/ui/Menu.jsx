import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Check } from 'lucide-react'

const ITEM =
  'flex min-h-9 cursor-pointer select-none items-center gap-2 rounded-md px-3 py-1 text-sm font-medium outline-none ' +
  'data-[highlighted]:bg-mist-soft focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ' +
  'data-[disabled]:cursor-not-allowed data-[disabled]:text-ash'

export default function Menu({ trigger, items = [], radioGroups = [], align = 'end' }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={4}
          collisionPadding={16}
          className="z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-48 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border border-hairline bg-paper p-1 shadow-xl"
        >
          {radioGroups.map(({ label, value, onValueChange, options, disabled }) => (
            <DropdownMenu.RadioGroup key={label} aria-label={label} value={value} onValueChange={onValueChange}>
              <DropdownMenu.Label className="px-3 pb-1 pt-2 text-xs font-semibold text-ash">{label}</DropdownMenu.Label>
              {options.map(({ value: option, label: optionLabel, lang }) => (
                <DropdownMenu.RadioItem key={option} value={option} disabled={disabled} className={`${ITEM} text-ink`}>
                  <span className="size-4 shrink-0">
                    <DropdownMenu.ItemIndicator><Check aria-hidden="true" className="size-4" /></DropdownMenu.ItemIndicator>
                  </span>
                  <span lang={lang}>{optionLabel}</span>
                </DropdownMenu.RadioItem>
              ))}
            </DropdownMenu.RadioGroup>
          ))}
          {items.map(({ label, icon: Icon, onSelect, disabled, destructive }) => (
            <DropdownMenu.Item
              key={label}
              onSelect={onSelect}
              disabled={disabled}
              className={[
                ITEM,
                destructive ? 'text-danger' : 'text-ink',
              ].join(' ')}
            >
              {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
              {label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
