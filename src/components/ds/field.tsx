import { CircleAlert } from 'lucide-react'
import { useId, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { PasswordInput } from './password-input'

export type FieldKind = 'text' | 'email' | 'password' | 'select' | 'textarea'

type ControlProps = Omit<ComponentPropsWithoutRef<'input'>, 'children' | 'type'>

export type FieldProps = ControlProps & {
  children?: ReactNode
  error?: string
  hideLabel?: string
  hint?: string
  kind?: FieldKind
  label: string
  name: string
  /** Password only: the names of the show/hide button. */
  showLabel?: string
}

/** A labelled control with a hint and an error, all tied to it for screen readers. */
export function Field({ children, className, error, hideLabel, hint, kind = 'text', label, name, showLabel, id, ...rest }: FieldProps) {
  const generated = useId()
  const controlId = id ?? generated
  const hintId = `${controlId}-hint`
  const errorId = `${controlId}-error`
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined
  const common = {
    'aria-describedby': describedBy,
    'aria-invalid': error ? true : undefined,
    className: 'ds-input',
    id: controlId,
    name,
  }
  return (
    <div className={cn('ds-field', className)}>
      <label htmlFor={controlId}>{label}</label>
      {hint ? <p className="ds-field-hint" id={hintId}>{hint}</p> : null}
      {kind === 'select' ? (
        <select {...(rest as ComponentPropsWithoutRef<'select'>)} {...common} className="ds-input ds-select">{children}</select>
      ) : kind === 'textarea' ? (
        <textarea {...(rest as ComponentPropsWithoutRef<'textarea'>)} {...common} className="ds-input ds-textarea" />
      ) : kind === 'password' ? (
        <PasswordInput {...rest} {...common} hideLabel={hideLabel ?? ''} showLabel={showLabel ?? ''} />
      ) : (
        <input {...rest} {...common} type={kind} />
      )}
      {error ? (
        <p className="ds-field-error" id={errorId}>
          <CircleAlert aria-hidden="true" className="ds-icon" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  )
}
