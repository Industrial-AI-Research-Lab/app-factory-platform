import { useTranslation } from '../../localization/useTranslation'
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'

import { maskBrand } from '../../utils/brand'
import { tenantScopeLabel, toggleScopeTenant } from '../../utils/workflowTenantScope'

export default function WorkflowTenantPicker({ options, scope, ownTenantId, onChange }) {
  const t = useTranslation()
  const [open, setOpen] = useState(false)
  const picked = scope.tenants.length ? scope.tenants : [ownTenantId]

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        title={t('workflowUi.tenant.pickerHelp')}
        className="flex items-center gap-2 px-3 py-1.5 bg-paper border border-control-line rounded text-sm text-ink hover:bg-mist-soft max-w-[240px]"
      >
        <span className="text-ash shrink-0">{t('workflowUi.tenant.pickerLabel')}</span>
        <span className="truncate">{scope.all ? t('workflowUi.tenant.all') : maskBrand(tenantScopeLabel(scope, ownTenantId))}</span>
        <ChevronDown className="w-4 h-4 ml-auto shrink-0" />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-64 bg-mist border border-hairline rounded-lg shadow-xl max-h-72 overflow-y-auto py-1">
          <label className="flex items-center gap-2 px-3 py-1.5 text-sm text-ink hover:bg-mist-soft cursor-pointer border-b border-hairline">
            <input
              type="checkbox"
              checked={scope.all}
              onChange={() => onChange({ ...scope, all: !scope.all })}
            />
            {t('workflowUi.tenant.all')}
          </label>
          {options.map(option => (
            <label
              key={option.id}
              className={`flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-mist-soft cursor-pointer ${
                scope.all ? 'text-ash' : 'text-ink'
              }`}
            >
              <input
                type="checkbox"
                disabled={scope.all}
                checked={scope.all || picked.includes(option.id)}
                onChange={() => onChange(toggleScopeTenant(scope, option.id, ownTenantId))}
              />
              <span className="truncate">{maskBrand(option.label)}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
