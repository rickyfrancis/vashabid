'use client'

import { useId, useState } from 'react'
import { cn } from '@/lib/cn'

/** An on/off setting that takes effect at once (a checkbox is for a form that is sent later). */
export function Switch({
  checked,
  className,
  defaultChecked = false,
  disabled,
  label,
  onCheckedChange,
}: {
  checked?: boolean
  className?: string
  defaultChecked?: boolean
  disabled?: boolean
  label: string
  onCheckedChange?: (checked: boolean) => void
}) {
  const [inner, setInner] = useState(defaultChecked)
  const on = checked ?? inner
  const id = useId()
  return (
    <span className={cn('ds-switch-row', className)}>
      <span className="ds-switch-label" id={id}>{label}</span>
      <button
        aria-checked={on}
        aria-labelledby={id}
        className="ds-switch"
        disabled={disabled}
        onClick={() => {
          setInner(!on)
          onCheckedChange?.(!on)
        }}
        role="switch"
        type="button"
      />
    </span>
  )
}
