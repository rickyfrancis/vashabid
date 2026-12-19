'use client'

import { useState, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type SegmentedOption = { value: string; label: ReactNode; disabled?: boolean }

/** A few exclusive choices side by side, built on radio buttons: arrow keys and form posts work natively. */
export function SegmentedControl({
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  className,
  defaultValue,
  label,
  name,
  onValueChange,
  options,
  value,
}: {
  'aria-describedby'?: string
  'aria-invalid'?: boolean
  className?: string
  defaultValue?: string
  label: string
  name: string
  onValueChange?: (value: string) => void
  options: SegmentedOption[]
  value?: string
}) {
  const [inner, setInner] = useState(defaultValue ?? options[0]?.value)
  const selected = value ?? inner
  return (
    <div aria-describedby={describedBy} aria-invalid={invalid || undefined} aria-label={label} className={cn('ds-seg', className)} role="radiogroup">
      {options.map((option) => (
        <label key={option.value}>
          <input
            checked={selected === option.value}
            disabled={option.disabled}
            name={name}
            onChange={() => {
              setInner(option.value)
              onValueChange?.(option.value)
            }}
            type="radio"
            value={option.value}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  )
}
