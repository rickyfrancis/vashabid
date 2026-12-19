import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from '@/features/i18n/navigation'
import { cn } from '@/lib/cn'

export function ListGroup({ children, className }: { children: ReactNode; className?: string }) {
  return <ul className={cn('ds-list', className)}>{children}</ul>
}

export function ListRow({
  chevron,
  description,
  force,
  href,
  leading,
  onSelect,
  selected,
  title,
  trailing,
  value,
}: {
  /** Defaults to true for a link. */
  chevron?: boolean
  description?: ReactNode
  /** Shows a state on purpose (the gallery); a real row gets it from the pointer. */
  force?: 'focus' | 'hover' | 'pressed'
  href?: string
  /** A tile with an icon (a theme flag shows it in Native and Coded only). */
  leading?: ReactNode
  onSelect?: () => void
  /** The row of the page you are on. */
  selected?: boolean
  title: ReactNode
  trailing?: ReactNode
  value?: ReactNode
}) {
  const showChevron = chevron ?? Boolean(href)
  const content = (
    <>
      {leading ? <span aria-hidden="true" className="ds-tile">{leading}</span> : null}
      <span className="ds-row-text">
        <span className="ds-row-title">{title}</span>
        {description ? <span className="ds-row-description">{description}</span> : null}
      </span>
      {value !== undefined || trailing || showChevron ? (
        <span className="ds-row-trail">
          {value !== undefined ? <span>{value}</span> : null}
          {trailing}
          {showChevron ? <ChevronRight aria-hidden="true" className="ds-icon ds-chevron" data-chevron="" /> : null}
        </span>
      ) : null}
    </>
  )
  return (
    <li className="ds-list-item">
      {href ? (
        <Link aria-current={selected || undefined} className="ds-row" data-force={force} href={href}>{content}</Link>
      ) : onSelect ? (
        <button aria-current={selected || undefined} className="ds-row" data-force={force} onClick={onSelect} type="button">{content}</button>
      ) : (
        <div aria-current={selected || undefined} className="ds-row" data-force={force}>{content}</div>
      )}
    </li>
  )
}
