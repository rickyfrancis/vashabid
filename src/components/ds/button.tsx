import type { ComponentPropsWithoutRef, MouseEvent, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Spinner } from './small'

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

/** The classes of a button, for a link that should look like one. */
export function buttonClass({
  block,
  className,
  size = 'md',
  variant = 'primary',
}: { block?: boolean; className?: string; size?: ButtonSize; variant?: ButtonVariant } = {}) {
  return cn('ds-btn', `ds-btn-${variant}`, size !== 'md' && `ds-btn-${size}`, block && 'ds-btn-block', className)
}

export type ButtonProps = Omit<ComponentPropsWithoutRef<'button'>, 'children'> & {
  block?: boolean
  children: ReactNode
  /** Busy: the label stays, a spinner shows, clicks are ignored, focus is kept. */
  loading?: boolean
  /** What a screen reader hears while loading. */
  loadingLabel?: string
  size?: ButtonSize
  variant?: ButtonVariant
}

export function Button({
  block,
  children,
  className,
  disabled,
  loading,
  loadingLabel,
  onClick,
  size,
  type = 'button',
  variant,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      className={buttonClass({ block, className, size, variant })}
      data-loading={loading || undefined}
      disabled={disabled}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        if (loading) return event.preventDefault()
        onClick?.(event)
      }}
      type={type}
    >
      {loading ? <Spinner /> : null}
      {children}
      {loading && loadingLabel ? <span className="ds-sr-only">{loadingLabel}</span> : null}
    </button>
  )
}

export function IconButton({
  children,
  className,
  label,
  type = 'button',
  ...props
}: Omit<ComponentPropsWithoutRef<'button'>, 'aria-label'> & { label: string }) {
  return (
    <button {...props} aria-label={label} className={cn('ds-icon-btn', className)} type={type}>
      {children}
    </button>
  )
}
