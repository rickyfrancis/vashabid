'use client'

import { useTranslations } from 'next-intl'

import { usePathname } from '@/features/i18n/navigation'
import { FrameLink } from './frame-link'
import { isCurrentItem, type NavItem } from './navigation'
import { NavIcon } from './nav-icons'

/** The bottom tabs of a phone (below 600 px): the account's main places, thumb height, above the safe area. */
export function TabBar({ items }: { items: NavItem[] }) {
  const t = useTranslations('Frame')
  const pathname = usePathname()

  return (
    <nav aria-label={t('tabsNav')} className="ds-chrome ds-tabbar">
      <ul>
        {items.map((item) => {
          const { href, name } = item
          const current = isCurrentItem(pathname, item)
          return (
            <li key={href}>
              <FrameLink aria-current={current ? 'page' : undefined} className="ds-tabbar-item" href={href}>
                <span className="ds-tabbar-pill">
                  <NavIcon item={item} />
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
