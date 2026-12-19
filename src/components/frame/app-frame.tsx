import Link from 'next/link'
import type { ReactNode } from 'react'

/**
 * A minimal stand-in for the app frame of slice 4 (#173, u4), with exactly its signature: the title, the status column
 * from 1280 px, actions beside the title and a way back. The real frame replaces this file at merge. It stays inside
 * the site's `<main>`, so it makes none of its own.
 */
export function AppFrame({
  actions,
  back,
  children,
  statusColumn,
  title,
}: {
  actions?: ReactNode
  back?: { href: string; label: string }
  children: ReactNode
  statusColumn?: ReactNode
  title: string
}) {
  return (
    <div className="ds-root ds-frame">
      <div className="ds-frame-body">
        <div className="ds-frame-main">
          {back ? <Link className="ds-frame-back" href={back.href}>{back.label}</Link> : null}
          <header className="ds-frame-head">
            <h1 className="ds-t-display">{title}</h1>
            {actions ? <div className="ds-frame-actions">{actions}</div> : null}
          </header>
          {children}
        </div>
        {statusColumn ? <aside className="ds-frame-status">{statusColumn}</aside> : null}
      </div>
    </div>
  )
}
