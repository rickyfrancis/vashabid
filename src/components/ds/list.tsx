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
  href,
  leading,
  onSelect,
  title,
  trailing,
  value,
}: {
  /** Defaults to true for a link. */
  chevron?: boolean
  description?: ReactNode
  href?: string
  /** A tile with an icon (a theme flag shows it in Native and Coded only). */
  leading?: ReactNode
  onSelect?: () => void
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
        <Link className="ds-row" href={href}>{content}</Link>
      ) : onSelect ? (
        <button className="ds-row" onClick={onSelect} type="button">{content}</button>
      ) : (
        <div className="ds-row">{content}</div>
      )}
    </li>
  )
}
