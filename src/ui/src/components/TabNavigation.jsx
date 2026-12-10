import { useId, useState } from 'react'

const VARIANTS = {
  underline: {
    header: 'border-b border-hairline mb-4',
    row: '-mb-px flex overflow-x-auto lg:flex-wrap',
    tab: 'shrink-0 whitespace-nowrap px-2 py-2 font-medium text-sm transition-colors relative sm:px-3',
    active: 'text-ink border-b-2 border-ink',
    idle: 'text-ash hover:text-ink',
  },
  segmented: {
    header: 'mb-4 overflow-x-auto',
    row: 'inline-flex rounded-lg bg-mist p-1',
    tab: 'shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 font-medium text-sm transition-colors',
    active: 'bg-paper text-ink shadow',
    idle: 'text-graphite hover:text-ink',
  },
}

/** Uncontrolled: defaultTab only. Controlled: pass activeTab + onTabChange. */
export default function TabNavigation({ tabs, defaultTab = 0, activeTab: controlledTab, onTabChange, variant = 'underline' }) {
  const [internalTab, setInternalTab] = useState(defaultTab)
  const isControlled = controlledTab !== undefined && controlledTab !== null
  const activeTab = isControlled ? controlledTab : internalTab
  const baseId = useId()
  const style = VARIANTS[variant] ?? VARIANTS.underline

  const selectTab = (index) => {
    if (isControlled) onTabChange?.(index)
    else setInternalTab(index)
  }

  return (
    <div className="w-full">
      {/* Tab Headers - Compact */}
      <div className={style.header}>
        <div role="tablist" className={style.row}>
          {tabs.map((tab, index) => (
            <button
              key={index}
              type="button"
              role="tab"
              id={`${baseId}-tab-${index}`}
              aria-selected={activeTab === index}
              aria-controls={`${baseId}-panel`}
              onClick={() => selectTab(index)}
              className={`${style.tab} ${activeTab === index ? style.active : style.idle}`}
            >
              <div className="flex items-center gap-2">
                {tab.icon && <span className="w-4 h-4">{tab.icon}</span>}
                <span>{tab.label}</span>
                {tab.badge && <span className="text-xs tabular-nums text-ash">{tab.badge}</span>}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-tab-${activeTab}`} className="tab-content">
        {tabs[activeTab]?.content}
      </div>
    </div>
  )
}
