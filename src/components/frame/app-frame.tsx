import { ArrowLeft } from 'lucide-react'

import { Link } from '@/features/i18n/navigation'

/**
 * A page inside the frame (#172): the h1 with an optional back link and actions, the content, and from 1280 px a status
 * column beside it where the page gives one. The navigation itself stands in the layout, around every page.
 */
export function AppFrame({
  actions,
  back,
  children,
  statusColumn,
  statusLabel,
  title,
}: {
  actions?: React.ReactNode
  back?: { href: string; label: React.ReactNode }
  children: React.ReactNode
  statusColumn?: React.ReactNode
  /** The status column's name: the side navigation is a complementary region too. */
  statusLabel?: string
  title: React.ReactNode
}) {
  return (
    // Its own root: the frame around pages may be off while the area of the page is on. Twice over does no harm.
    <div className="ds-root ds-app-cols" data-with-status={statusColumn ? 'true' : undefined}>
      <div className="ds-page">
        <div className="ds-page-head">
          {back ? (
            <Link className="ds-back" href={back.href}>
              <ArrowLeft aria-hidden="true" className="ds-icon" />
              {back.label}
            </Link>
          ) : null}
          <div className="ds-page-title-row">
            <h1 className="ds-t-display">{title}</h1>
            {actions ? <div className="ds-page-actions">{actions}</div> : null}
          </div>
        </div>
        {children}
      </div>
      {statusColumn ? <aside aria-label={statusLabel} className="ds-status-col">{statusColumn}</aside> : null}
    </div>
  )
}
