import { useTranslation } from '../../localization/useTranslation'
import { Fragment } from 'react'
import { AlertTriangle, ArrowDown, ArrowUp, Check, CornerDownLeft, Plus, Search, X } from 'lucide-react'

import { maskBrand } from '../../utils/brand'
import { highlightSegments, longDescriptionExcerpt, pickerOptionId } from '../../utils/workflowSearch'
import { SYSTEM_TENANT_ID } from '../../utils/workflowTenantScope'
import TenantBadge from './TenantBadge'

function HighlightedText({ text, tokens }) {
  return highlightSegments(text, tokens).map((segment, i) => (
    segment.hit
      ? <mark key={i} className="bg-info-soft text-info rounded-sm">{segment.text}</mark>
      : <Fragment key={i}>{segment.text}</Fragment>
  ))
}

function WorkflowOption({ id, index, row, tokens, active, current, showBadge, onActivate, onPick }) {
  const t = useTranslation()
  const { workflow, view, longOnlyToken } = row
  const tone = current
    ? (active ? 'bg-info-soft' : 'bg-info-soft')
    : (active ? 'bg-mist' : '')
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      aria-current={current ? 'true' : undefined}
      data-workflow-id={workflow.id}
      onMouseMove={() => onActivate(index)}
      onClick={() => onPick(index)}
      className={`group px-3 py-2 cursor-pointer ${tone}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className={`truncate min-w-0 text-sm font-medium ${current ? 'text-info' : 'text-ink'}`}>
          <HighlightedText text={view.shownName} tokens={tokens} />
        </span>
        {(showBadge || current) && (
          <span className="ml-auto flex items-center gap-1.5 shrink-0">
            {showBadge && <TenantBadge tenantId={workflow.tenant_id} />}
            {current && <Check className="w-3.5 h-3.5 text-info" />}
          </span>
        )}
      </div>
      {view.showWireName && (
        <div className="font-mono text-xs leading-4 text-ash group-aria-selected:text-graphite truncate">
          <HighlightedText text={view.wireName} tokens={tokens} />
        </div>
      )}
      {longOnlyToken ? (
        <div className="mt-0.5 text-xs text-graphite group-aria-selected:text-ink truncate">
          <span className="text-ash group-aria-selected:text-graphite">{t('workflowUi.picker.longDescription')} </span>
          <HighlightedText text={longDescriptionExcerpt(view.longDescription, longOnlyToken)} tokens={tokens} />
        </div>
      ) : view.shortDescription && (
        <div className="mt-0.5 text-xs text-ash group-aria-selected:text-graphite truncate">
          <HighlightedText text={view.shortDescription} tokens={tokens} />
        </div>
      )}
    </div>
  )
}

function Kbd({ children }) {
  return (
    <kbd className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded border border-hairline bg-mist text-graphite font-mono text-xs leading-none">
      {children}
    </kbd>
  )
}

export default function WorkflowPickerPanel({
  idBase,
  inputRef,
  listRef,
  query,
  onQueryChange,
  onClear,
  onKeyDown,
  model,
  activeIndex,
  onActivate,
  onPick,
  currentWorkflowId,
  currentName,
  dirty,
  showTenants,
}) {
  const t = useTranslation()
  const listboxId = `${idBase}-listbox`
  const warningId = `${idBase}-warning`
  const newIndex = model.rows.length
  const searching = model.tokens.length > 0
  const grouped = Boolean(model.groups)
  const counter = searching
    ? t('workflowUi.picker.results', { results: model.rows.length, total: model.total })
    : t('workflowUi.picker.count', { count: model.total })

  // Clicks in the panel must not take focus from the search field, which owns the keyboard;
  // the scroll area itself is left alone so its scrollbar can still be dragged.
  const keepSearchFocused = (e) => {
    if (e.target !== inputRef?.current && e.target !== listRef?.current) e.preventDefault()
  }

  const renderRow = (row, index) => (
    <WorkflowOption
      key={row.workflow.id}
      id={pickerOptionId(idBase, index)}
      index={index}
      row={row}
      tokens={model.tokens}
      active={index === activeIndex}
      current={row.workflow.id === currentWorkflowId}
      showBadge={showTenants && !grouped}
      onActivate={onActivate}
      onPick={onPick}
    />
  )

  let offset = 0
  const rows = grouped
    ? model.groups.map((group) => {
      const start = offset
      offset += group.rows.length
      const headerId = `${idBase}-group-${start}`
      const tone = group.tenantId === SYSTEM_TENANT_ID ? 'text-warning' : 'text-ash'
      return (
        <div key={group.tenantId ?? 'none'} role="group" aria-labelledby={headerId}>
          <div
            id={headerId}
            data-group-header="true"
            className={`sticky top-0 z-10 flex items-center justify-between px-3 pt-2 pb-1 bg-paper border-b border-hairline text-xs font-semibold uppercase tracking-wider ${tone}`}
          >
            <span>{maskBrand(group.label)}</span>
            <span className="tabular-nums font-normal text-ash">{group.rows.length}</span>
          </div>
          {group.rows.map((row, i) => renderRow(row, start + i))}
        </div>
      )
    })
    : model.rows.map(renderRow)

  return (
    <div
      onMouseDown={keepSearchFocused}
      className="absolute z-50 mt-1 w-[480px] max-w-[calc(100vw-2rem)] bg-paper border border-hairline rounded-lg shadow-2xl shadow-shadow/10 overflow-hidden"
    >
      <div className="flex items-center gap-2 px-3 border-b border-hairline">
        <Search className="w-4 h-4 text-ash shrink-0" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={pickerOptionId(idBase, activeIndex)}
          aria-describedby={dirty ? warningId : undefined}
          aria-label={t('workflowUi.picker.search')}
          placeholder={t('workflowUi.picker.search')}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={onKeyDown}
          className="flex-1 min-w-0 bg-transparent py-2.5 text-sm text-ink placeholder:text-ash caret-ink focus-visible:outline-offset-[-2px]"
        />
        <span className="text-xs tabular-nums text-ash whitespace-nowrap">{counter}</span>
        {query && (
          <button
            type="button"
            aria-label={t('workflowUi.picker.clear')}
            onClick={onClear}
            className="p-1 -mr-1 rounded text-ash hover:text-ink hover:bg-mist-soft"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      {dirty && (
        <div
          id={warningId}
          className="flex items-start gap-2 px-3 py-1.5 text-xs leading-4 text-warning bg-warning-soft border-b border-warning-line"
        >
          <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0" />
          <span>{t('workflowUi.picker.unsaved', { name: maskBrand(currentName) || t('workflowUi.editor.untitled') })}</span>
        </div>
      )}
      <div id={listboxId} role="listbox" aria-label={t('workflowUi.picker.title')}>
        <div
          ref={listRef}
          className="relative max-h-[min(440px,calc(100vh_-_14rem))] overflow-y-auto overscroll-contain [scrollbar-width:thin]"
        >
          {rows}
          {searching && model.rows.length === 0 && (
            <div className="px-6 py-10 text-center">
              <div className="text-sm text-graphite">{t('workflowUi.picker.empty', { query: query.trim() })}</div>
              <div className="mt-1 text-xs text-ash">{t('workflowUi.picker.searchHelp')}</div>
            </div>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 pl-1.5 pr-3 py-1.5 border-t border-hairline">
          <div
            id={pickerOptionId(idBase, newIndex)}
            role="option"
            aria-selected={activeIndex === newIndex}
            onMouseMove={() => onActivate(newIndex)}
            onClick={() => onPick(newIndex)}
            className={`flex items-center gap-1.5 px-2 py-1.5 rounded text-sm text-success cursor-pointer ${activeIndex === newIndex ? 'bg-mist' : ''}`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('workflowUi.picker.create')}</span>
          </div>
          <div aria-hidden="true" className="flex items-center gap-3 text-xs text-ash select-none">
            <span className="flex items-center gap-1">
              <Kbd><ArrowUp className="w-3 h-3" /></Kbd>
              <Kbd><ArrowDown className="w-3 h-3" /></Kbd>
              <span className="ml-0.5">{t('workflowUi.picker.move')}</span>
            </span>
            <span className="flex items-center gap-1">
              <Kbd><CornerDownLeft className="w-3 h-3" /></Kbd>
              <span className="ml-0.5">{t('workflowUi.picker.open')}</span>
            </span>
            <span className="flex items-center gap-1">
              <Kbd>esc</Kbd>
              <span className="ml-0.5">{t('workflowUi.picker.close')}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
