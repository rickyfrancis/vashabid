import { Check, CircleAlert, Info, TriangleAlert } from 'lucide-react'
import type { ComponentPropsWithoutRef, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function VisuallyHidden({ children, className, ...props }: ComponentPropsWithoutRef<'span'>) {
  return <span {...props} className={cn('ds-sr-only', className)}>{children}</span>
}

export function Kbd({ children, className, ...props }: ComponentPropsWithoutRef<'kbd'>) {
  return <kbd {...props} className={cn('ds-kbd', className)}>{children}</kbd>
}

export function Spinner({ label }: { label?: string }) {
  return label ? (
    <span aria-label={label} className="ds-spinner" role="status" />
  ) : (
    <span aria-hidden="true" className="ds-spinner" />
  )
}

/** A placeholder while content loads. Hidden from screen readers: the page announces loading itself. */
export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <span aria-hidden="true" className={cn('ds-skeleton', className)} style={style} />
}

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'
export function Badge({ children, className, tone = 'neutral', ...props }: ComponentPropsWithoutRef<'span'> & { tone?: BadgeTone }) {
  return <span {...props} className={cn('ds-badge', `ds-badge-${tone}`, className)}>{children}</span>
}

export function Avatar({ className, label, name }: { className?: string; label?: string; name: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => [...part][0]?.toUpperCase() ?? '')
    .join('')
  return (
    <span aria-label={label} className={cn('ds-avatar', className)} role={label ? 'img' : undefined}>
      <span aria-hidden="true">{initials}</span>
    </span>
  )
}

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger'
const noticeIcon = { info: Info, success: Check, warning: TriangleAlert, danger: CircleAlert }

export function Notice({
  action,
  children,
  className,
  live = true,
  title,
  tone = 'info',
}: {
  action?: ReactNode
  children?: ReactNode
  className?: string
  /** Off where the focus moves to it: it is then said once by that, not by a live region as well. */
  live?: boolean
  title?: string
  tone?: NoticeTone
}) {
  const Icon = noticeIcon[tone]
  return (
    <div className={cn('ds-notice', `ds-notice-${tone}`, className)} role={live ? (tone === 'danger' ? 'alert' : 'status') : undefined}>
      <Icon aria-hidden="true" className="ds-icon" />
      <div className="ds-notice-body">
        {title ? <p className="ds-notice-title">{title}</p> : null}
        {children ? <div>{children}</div> : null}
        {action ? <div className="ds-notice-action">{action}</div> : null}
      </div>
    </div>
  )
}

export function Card({ children, className, ...props }: ComponentPropsWithoutRef<'div'>) {
  return <div {...props} className={cn('ds-card', className)}>{children}</div>
}

export function EmptyState({
  action,
  children,
  icon,
  title,
}: {
  action?: ReactNode
  children?: ReactNode
  icon?: ReactNode
  title: string
}) {
  return (
    <div className="ds-empty">
      {icon ? <span aria-hidden="true" className="ds-empty-glyph">{icon}</span> : null}
      <h2 className="ds-empty-title">{title}</h2>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  )
}
