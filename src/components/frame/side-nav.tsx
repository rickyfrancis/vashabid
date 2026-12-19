'use client'

import { useTranslations } from 'next-intl'

import { Link, usePathname } from '@/features/i18n/navigation'
import { Logo } from '@/components/ds'
import { AccountButton } from './account-sheet'
import { FrameLink } from './frame-link'
import { isCurrentPage, type NavItem } from './navigation'
import { navIcons } from './nav-icons'

function NavLink({ item }: { item: NavItem }) {
  const t = useTranslations('Frame')
  const pathname = usePathname()
  const Icon = navIcons[item.name]
  return (
    <FrameLink aria-current={isCurrentPage(pathname, item.href) ? 'page' : undefined} className="ds-nav-item" href={item.href}>
      <span className="ds-nav-pill">
        <Icon aria-hidden="true" className="ds-icon" />
      </span>
      <span className="ds-nav-label">{t(`nav.${item.name}`)}</span>
    </FrameLink>
  )
}

/** A rail from 600 px (icons with small labels) and a sidebar from 1024 px (the logo, the places, the rest of the site). */
export function SideNav({ logo, more, tabs }: { logo: { href: string; label: string }; more: NavItem[]; tabs: NavItem[] }) {
  const t = useTranslations('Frame')
  return (
    <aside className="ds-chrome ds-sidenav">
      <Link aria-label={logo.label} className="ds-sidenav-logo" href={logo.href}>
        <Logo />
      </Link>
      <nav aria-label={t('mainNav')}>
        <ul>
          {tabs.map((item) => (
            <li key={item.href}>
              <NavLink item={item} />
            </li>
          ))}
        </ul>
      </nav>
      <nav aria-label={t('moreSections')} className="ds-sidenav-more">
        <ul>
          {more.map((item) => (
            <li key={item.href}>
              <NavLink item={item} />
            </li>
          ))}
        </ul>
      </nav>
      <div className="ds-sidenav-account" data-testid="account-signed-in">
        <AccountButton wide />
      </div>
    </aside>
  )
}
