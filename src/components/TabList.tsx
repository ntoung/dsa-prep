// A WAI-ARIA tablist (https://www.w3.org/WAI/ARIA/apg/patterns/tabs/):
// role="tab" buttons with aria-selected/aria-controls, a roving tabindex so
// the whole strip is one Tab stop, and Left/Right/Home/End to move between
// tabs. Activation is automatic (moving focus selects the tab) since every
// panel here renders instantly. The panels themselves are the caller's -
// they need role="tabpanel", the id passed back via panelId, and
// aria-labelledby pointing at tabId of the selected tab.
import { type KeyboardEvent, useRef } from 'react'

export interface TabItem<T extends string> {
  id: T
  label: string
}

interface TabListProps<T extends string> {
  tabs: readonly TabItem<T>[]
  selectedId: T
  onSelect: (id: T) => void
  // Accessible name for the strip as a whole.
  label: string
  className: string
  tabId: (id: T) => string
  panelId: (id: T) => string
}

function targetIndex(key: string, current: number, count: number): number | null {
  if (key === 'ArrowRight') return (current + 1) % count
  if (key === 'ArrowLeft') return (current - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}

export function TabList<T extends string>({ tabs, selectedId, onSelect, label, className, tabId, panelId }: TabListProps<T>) {
  const listRef = useRef<HTMLDivElement>(null)

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = targetIndex(event.key, index, tabs.length)
    if (next === null) return
    event.preventDefault()
    onSelect(tabs[next].id)
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
  }

  return (
    <div ref={listRef} className={className} role="tablist" aria-label={label}>
      {tabs.map(({ id, label: tabLabel }, index) => {
        const isSelected = id === selectedId
        return (
          <button
            key={id}
            type="button"
            role="tab"
            id={tabId(id)}
            aria-selected={isSelected}
            aria-controls={panelId(id)}
            tabIndex={isSelected ? 0 : -1}
            className={isSelected ? 'is-active' : ''}
            onClick={() => onSelect(id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {tabLabel}
          </button>
        )
      })}
    </div>
  )
}
