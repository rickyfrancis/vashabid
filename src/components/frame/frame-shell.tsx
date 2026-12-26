'use client'

import { useTranslations } from 'next-intl'

import { Logo } from '@/components/ds'
import { examsOf } from '@/features/account-features/features'
import { HeaderSwitch } from '@/features/exam-area/header-switch'
import { keptFrom } from '@/features/exam-area/origin'
import { useOrigin } from '@/features/exam-area/origin-link'
import { ExamIdentity } from '@/features/exams/exam-identity'
import type { DesignPreferences } from '@/features/design/preferences'
import { Link, usePathname } from '@/features/i18n/navigation'
import { FrameNavigation } from '@/features/native-navigation/frame-navigation'
import { AccountButton, AccountSheetProvider } from './account-sheet'
import { FrameFooter } from './frame-footer'
import { frameNavigation, pagesAhead } from './navigation'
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
  home = '/',
  notice,
  user,
}: {
  children: React.ReactNode
  design: DesignPreferences
  /** The address of the account's start page (#213): the logo leads there. */
  home?: string
  notice?: React.ReactNode
  user: FrameUser | null
}) {
  const t = useTranslations('Frame')
  const { more, tabs } = frameNavigation(user, usePathname())
  const origin = useOrigin()
  // An exam's own tabs keep the way back to where the learner came from (#216).
  const shownTabs = tabs.map((tab) => (tab.icon ? { ...tab, href: keptFrom(tab.href, origin) } : tab))
  const navigation = useTranslations('Navigation')
  const granted = examsOf(user)
  const logo = { href: home, label: `Vashabid. ${navigation(home === '/' ? 'home' : 'examHome')}` }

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
            <SideNav logo={logo} more={more} tabs={shownTabs} />
          </>
        ) : (
          <SignedOutHeader sections={more} />
        )}
        <div className="ds-frame-main">
          {notice}
          {/* On an exam's pages, and on those of the site that stand in its frame: which exam this is (#216). */}
          {granted.length > 0 ? (
            <HeaderSwitch
              exam={
                <nav aria-label={t('thisExam')} className="ds-chrome mx-auto w-full max-w-4xl px-4 pt-3 sm:px-8" data-testid="exam-bar">
                  <ExamIdentity granted={granted} />
                </nav>
              }
              site={null}
            />
          ) : null}
          <main id="main-content" tabIndex={-1}>
            {children}
          </main>
          <FrameFooter />
        </div>
        {user ? <TabBar items={shownTabs} /> : null}
        <FrameNavigation tabs={pagesAhead(user, tabs)} />
      </AccountSheetProvider>
    </FrameBody>
  )
}
