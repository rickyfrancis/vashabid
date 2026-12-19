import type { ComponentPropsWithoutRef, ReactNode } from 'react'
import { cn } from '@/lib/cn'

type ChoiceProps = Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'children'> & { label: ReactNode; hint?: ReactNode }

export function Checkbox({ className, hint, label, ...props }: ChoiceProps) {
  return (
    <label className={cn('ds-choice', className)}>
      <input {...props} className="ds-choice-input ds-checkbox" type="checkbox" />
      <span className="ds-choice-text">
        {label}
        {hint ? <span className="ds-choice-hint">{hint}</span> : null}
      </span>
    </label>
  )
}

export function Radio({ className, hint, label, ...props }: ChoiceProps) {
  return (
    <label className={cn('ds-choice', className)}>
      <input {...props} className="ds-choice-input ds-radio" type="radio" />
      <span className="ds-choice-text">
        {label}
        {hint ? <span className="ds-choice-hint">{hint}</span> : null}
      </span>
    </label>
  )
}
