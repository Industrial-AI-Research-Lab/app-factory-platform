import { useTranslation } from '../../localization/useTranslation'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'

import { maskBrand } from '../../utils/brand'
import { pickerOptionId, workflowPickerModel } from '../../utils/workflowSearch'
import TenantBadge from './TenantBadge'
import WorkflowPickerPanel from './WorkflowPickerPanel'

const PAGE_STEP = 8

// Scrolls only the list: scrollIntoView would also scroll the page whenever the open panel
// reaches past the bottom of a short window, shifting the whole Builder up.
function scrollIntoList(list, option) {
  if (!list || !option || !list.contains(option)) return
  const stickyHeader = option.closest('[role="group"]')?.querySelector('[data-group-header]')
  const top = option.offsetTop - (stickyHeader?.offsetHeight ?? 0)
  const bottom = option.offsetTop + option.offsetHeight
  if (top < list.scrollTop) list.scrollTop = top
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight
}

export default function WorkflowPicker({
  workflows,
  currentWorkflowId,
  currentName,
  currentTenantId,
  dirty,
  showTenants,
  onSelect,
  onNew,
}) {
  const t = useTranslation()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const containerRef = useRef(null)
  const buttonRef = useRef(null)
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const idBase = useId()

  const model = useMemo(
    () => workflowPickerModel(workflows, query, { groupByTenant: showTenants }),
    [workflows, query, showTenants],
  )
  const newWorkflowIndex = model.rows.length
  const highlightedIndex = Math.min(activeIndex, newWorkflowIndex)

  const close = useCallback(({ refocus }) => {
    setOpen(false)
    setQuery('')
    if (refocus) buttonRef.current?.focus()
  }, [])

  const openList = () => {
    const current = model.rows.findIndex(row => row.workflow.id === currentWorkflowId)
    setActiveIndex(current === -1 ? 0 : current)
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return undefined
    inputRef.current?.focus()
    // A pointerdown, caught on the way down: the canvas and its nodes stop mousedown from
    // reaching the document, so the usual bubbling mousedown listener misses presses there.
    const onOutsidePress = (e) => {
      if (!containerRef.current?.contains(e.target)) close({ refocus: false })
    }
    const onEscape = (e) => {
      if (e.key !== 'Escape' || e.isComposing) return
      e.preventDefault()
      close({ refocus: true })
    }
    document.addEventListener('pointerdown', onOutsidePress, true)
    document.addEventListener('keydown', onEscape)
    return () => {
      document.removeEventListener('pointerdown', onOutsidePress, true)
      document.removeEventListener('keydown', onEscape)
    }
  }, [open, close])

  useEffect(() => {
    if (!open) return
    scrollIntoList(listRef.current, document.getElementById(pickerOptionId(idBase, highlightedIndex)))
  }, [open, highlightedIndex, idBase, query])

  const pick = (index) => {
    const row = model.rows[index]
    if (!row && index !== newWorkflowIndex) return
    close({ refocus: true })
    // Loading the open workflow again would replace its unsaved edits with the listed copy.
    if (row && row.workflow.id === currentWorkflowId) return
    if (row) onSelect(row.workflow)
    else onNew()
  }

  const onSearchKeyDown = (e) => {
    if (e.nativeEvent.isComposing) return
    const moveTo = (index) => {
      e.preventDefault()
      setActiveIndex(Math.max(0, Math.min(newWorkflowIndex, index)))
    }
    if (e.key === 'ArrowDown') moveTo(highlightedIndex + 1)
    else if (e.key === 'ArrowUp') moveTo(highlightedIndex - 1)
    else if (e.key === 'PageDown') moveTo(highlightedIndex + PAGE_STEP)
    else if (e.key === 'PageUp') moveTo(highlightedIndex - PAGE_STEP)
    else if (e.key === 'Enter') {
      e.preventDefault()
      pick(highlightedIndex)
    } else if (e.key === 'Tab') {
      e.preventDefault()
      close({ refocus: true })
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? close({ refocus: false }) : openList())}
        className="flex items-center gap-2 px-3 py-1.5 bg-paper border border-control-line rounded text-sm text-ink hover:bg-mist-soft min-w-[200px]"
      >
        <span className="truncate">{maskBrand(currentName) || t('workflowUi.editor.untitled')}</span>
        {dirty && <span className="text-warning text-xs">*</span>}
        {showTenants && <TenantBadge tenantId={currentTenantId} />}
        <ChevronDown className={`w-4 h-4 ml-auto shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <WorkflowPickerPanel
          idBase={idBase}
          inputRef={inputRef}
          listRef={listRef}
          query={query}
          onQueryChange={(value) => {
            setQuery(value)
            setActiveIndex(0)
          }}
          onClear={() => {
            setQuery('')
            setActiveIndex(0)
            inputRef.current?.focus()
          }}
          onKeyDown={onSearchKeyDown}
          model={model}
          activeIndex={highlightedIndex}
          onActivate={setActiveIndex}
          onPick={pick}
          currentWorkflowId={currentWorkflowId}
          currentName={currentName}
          dirty={dirty}
          showTenants={showTenants}
        />
      )}
    </div>
  )
}
