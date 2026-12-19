'use client'

import { useTranslations } from 'next-intl'

import { Logo, buttonClass } from '@/components/ds'
import { Link, usePathname } from '@/features/i18n/navigation'
import { AccountButton } from './account-sheet'
import { FrameLink } from './frame-link'
import { isCurrentPage, type NavItem } from './navigation'

/**
 * The header of someone who is not signed in: the logo, sign in and the account sheet, and from 1024 px the sections in
 * a row (below that they are listed in the sheet).
 */
export function SignedOutHeader({ sections }: { sections: NavItem[] }) {
  const t = useTranslations('Frame')
  const pathname = usePathname()

  return (
    <header className="ds-chrome ds-public-header">
      <Link aria-label={`Vashabid. ${t('nav.home')}`} className="ds-public-logo" href="/">
        <Logo />
      </Link>
      <nav aria-label={t('mainNav')} className="ds-public-nav">
        <ul>
          {sections.map(({ href, name }) => (
            <li key={href}>
              <FrameLink aria-current={isCurrentPage(pathname, href) ? 'page' : undefined} href={href}>
                {t(`nav.${name}`)}
              </FrameLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="ds-public-actions" data-testid="account-signed-out">
        <Link className={buttonClass({ variant: 'secondary' })} href="/login">
          {t('account.signIn')}
        </Link>
        <AccountButton />
      </div>
    </header>
  )
}
