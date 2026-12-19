'use client'

import { useTranslations } from 'next-intl'

import { usePathname } from '@/features/i18n/navigation'
import { FrameLink } from './frame-link'
import { isCurrentPage, type NavItem } from './navigation'
import { navIcons } from './nav-icons'

/** The bottom tabs of a phone (below 600 px): the account's main places, thumb height, above the safe area. */
export function TabBar({ items }: { items: NavItem[] }) {
  const t = useTranslations('Frame')
  const pathname = usePathname()

  return (
    <nav aria-label={t('tabsNav')} className="ds-chrome ds-tabbar">
      <ul>
        {items.map(({ href, name }) => {
          const Icon = navIcons[name]
          const current = isCurrentPage(pathname, href)
          return (
            <li key={href}>
              <FrameLink aria-current={current ? 'page' : undefined} className="ds-tabbar-item" href={href}>
                <span className="ds-tabbar-pill">
                  <Icon aria-hidden="true" className="ds-icon" />
                </span>
                <span>{t(`nav.${name}`)}</span>
              </FrameLink>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
