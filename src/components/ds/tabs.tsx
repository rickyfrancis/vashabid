'use client'

import { useId, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type TabItem = { value: string; label: ReactNode; panel: ReactNode; disabled?: boolean }

/** Tabs with automatic activation: the arrow keys, Home and End move and select; only the selected tab is in the tab order. */
export function Tabs({
  className,
  label,
  onValueChange,
  tabs,
  value,
}: {
  className?: string
  label: string
  onValueChange: (value: string) => void
  tabs: TabItem[]
  value: string
}) {
  const base = useId()
  const tabId = (v: string) => `${base}-tab-${v}`
  const panelId = (v: string) => `${base}-panel-${v}`

  const usable = tabs.map((tab, index) => (tab.disabled ? -1 : index)).filter((index) => index >= 0)

  function onKeyDown(event: KeyboardEvent, index: number) {
    const at = usable.indexOf(index)
    const target =
      event.key === 'ArrowRight' ? usable[(at + 1) % usable.length]
      : event.key === 'ArrowLeft' ? usable[(at - 1 + usable.length) % usable.length]
      : event.key === 'Home' ? usable[0]
      : event.key === 'End' ? usable[usable.length - 1]
      : null
    if (target === null || target === undefined) return
    event.preventDefault()
    onValueChange(tabs[target].value)
    document.getElementById(tabId(tabs[target].value))?.focus()
  }

  const current = tabs.find((tab) => tab.value === value && !tab.disabled) ?? tabs[usable[0] ?? 0]
  return (
    <div className={cn('ds-tabs', className)}>
      <div aria-label={label} className="ds-tablist" role="tablist">
        {tabs.map((tab, index) => (
          <button
            aria-controls={tab.value === current.value ? panelId(tab.value) : undefined}
            aria-selected={tab.value === current.value}
            className="ds-tab"
            disabled={tab.disabled}
            id={tabId(tab.value)}
            key={tab.value}
            onClick={() => onValueChange(tab.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            role="tab"
            tabIndex={tab.value === current.value ? 0 : -1}
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div aria-labelledby={tabId(current.value)} className="ds-tabpanel" id={panelId(current.value)} role="tabpanel" tabIndex={0}>
        {current.panel}
      </div>
    </div>
  )
}
