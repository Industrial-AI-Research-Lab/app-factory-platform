import { useTranslation } from '../../localization/useTranslation'

const STEPS = [
  { id: 1, label: 'ZIP' },
  { id: 2, label: 'Dockerfile' },
  { id: 3, labelKey: 'adminUi.build' },
  { id: 4, labelKey: 'adminUi.connect' },
]

export default function McpZipWizardStepper({ currentStep }) {
  const t = useTranslation()
  return (
    <nav aria-label={t('adminUi.importProgress')} className="flex items-center gap-1 sm:gap-2 mb-4">
      {STEPS.map((step, idx) => {
        const done = currentStep > step.id
        const active = currentStep === step.id
        return (
          <div key={step.id} className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1 last:flex-none">
            <div
              className={`flex items-center gap-1.5 min-w-0 ${
                active ? 'text-violet' : done ? 'text-success' : 'text-ash'
              }`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold border ${
                  active
                    ? 'border-violet-line bg-violet-soft text-violet'
                    : done
                      ? 'border-success-line bg-success-soft text-success'
                      : 'border-hairline bg-mist text-ash'
                }`}
              >
                {done ? t('adminUi.okay') : step.id}
              </span>
              <span className="text-xs font-medium truncate hidden sm:inline">{step.labelKey ? t(step.labelKey) : step.label}</span>
            </div>
            {idx < STEPS.length - 1 && (
              <div
                className={`h-px flex-1 min-w-[8px] ${
                  currentStep > step.id ? 'bg-success-soft' : 'bg-mist'
                }`}
              />
            )}
          </div>
        )
      })}
    </nav>
  )
}
