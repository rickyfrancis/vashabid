'use client'

import { useTranslations } from 'next-intl'

import { Logo } from '@/components/ds'
import type { DesignPreferences } from '@/features/design/preferences'
import { Link } from '@/features/i18n/navigation'
import { FrameNavigation } from '@/features/native-navigation/frame-navigation'
import { AccountButton, AccountSheetProvider } from './account-sheet'
import { FrameFooter } from './frame-footer'
import { frameNavigation } from './navigation'
import { FrameBody } from './shell-mode'
import { SideNav } from './side-nav'
import { SignedOutHeader } from './signed-out-header'
import { TabBar } from './tab-bar'

type FrameUser = Parameters<typeof frameNavigation>[0] & { displayName?: string }

/**
 * The app frame (#172): skip link, a top bar and tabs on a phone, a rail from 600 px, a sidebar from 1024 px, the
 * account sheet and the footer. It stands in the root layout where the `frame` area is on; pages put their own title,
 * actions and status column in `AppFrame`.
 *
 * A client component (#184): on the design gallery's page it is then only named, not built. Its `user` therefore goes
 * to the browser: give it no more than `FrameUser` has.
 */
export function FrameShell({
  children,
  design,
  examHome = false,
  notice,
  user,
}: {
  children: React.ReactNode
  design: DesignPreferences
  /** The account's goal is the exam: the exam overview is its home (#170), and the logo leads there. */
  examHome?: boolean
  notice?: React.ReactNode
  user: FrameUser | null
}) {
  const t = useTranslations('Frame')
  const { more, tabs } = frameNavigation(user)
  const navigation = useTranslations('Navigation')
  const logo = { href: examHome ? '/exam' : '/', label: `Vashabid. ${navigation(examHome ? 'examHome' : 'home')}` }

  return (
    <FrameBody signedOut={!user}>
      <AccountSheetProvider design={design} more={more} name={user ? (user.displayName ?? '') : null}>
        <a className="ds-skip-link" href="#main-content">
          {t('skipToContent')}
        </a>
        {user ? (
          <>
            <header className="ds-chrome ds-topbar">
              <Link aria-label={logo.label} href={logo.href}>
                <Logo />
              </Link>
              <AccountButton />
            </header>
            <SideNav logo={logo} more={more} tabs={tabs} />
          </>
        ) : (
          <SignedOutHeader sections={more} />
        )}
        <div className="ds-frame-main">
          {notice}
          <main id="main-content" tabIndex={-1}>
            {children}
          </main>
          <FrameFooter />
        </div>
        {user ? <TabBar items={tabs} /> : null}
        <FrameNavigation tabs={tabs.map(({ href }) => href)} />
      </AccountSheetProvider>
    </FrameBody>
  )
}
