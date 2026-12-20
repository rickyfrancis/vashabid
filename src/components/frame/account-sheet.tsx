'use client'

import { Info, LogIn, LogOut, SlidersHorizontal, UserRound } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { createContext, use, useState, type ReactNode } from 'react'

import { Avatar, Sheet } from '@/components/ds'
import { logout } from '@/features/auth/actions'
import { useSignOutGuard } from '@/features/auth/sign-out-button'
import { SignupLink, WhenSignupOpen } from '@/features/auth/signup-link'
import { ThemePicker } from '@/features/design/theme-picker'
import type { DesignPreferences } from '@/features/design/preferences'
import { Link } from '@/features/i18n/navigation'
import { FrameLanguage } from './frame-language'
import { FrameLink } from './frame-link'
import { FrameSupportMode } from './frame-support-mode'
import type { NavItem } from './navigation'
import { navIcons } from './nav-icons'

const Opener = createContext<{ name: null | string; open: () => void }>({ name: null, open: () => {} })

/** Where the avatar buttons of the frame (top bar, sidebar) and the account sheet meet. */
export function AccountSheetProvider({
  account,
  children,
  design,
  more,
  name,
}: {
  /** The signed-in account, for what waits on the device when it signs out (#169). */
  account: null | number
  children: ReactNode
  design: DesignPreferences
  /** The other sections of the site, listed in the sheet for whoever has no room for them in the tabs. */
  more: NavItem[]
  /** The display name of the signed-in account; null for a visitor. */
  name: null | string
}) {
  const [open, setOpen] = useState(false)
  // The theme picker is made at the first opening and kept: made again, it would show the page's first look.
  const [opened, setOpened] = useState(false)
  const t = useTranslations('Frame')
  const nav = useTranslations('Frame.nav')
  const locale = useLocale()
  const signOut = useSignOutGuard(account)
  const close = () => setOpen(false)

  return (
    <Opener value={{ name, open: () => { setOpened(true); setOpen(true) } }}>
      {children}
      <Sheet closeLabel={t('closeAccount')} onClose={close} open={open} title={t('accountTitle')}>
        <div className="ds-account-sheet" data-testid="account-sheet">
          {name === null ? (
            <>
              <p className="ds-t-meta">{t('account.signedOut')}</p>
              {/* Both ways in lead away from this page: a click on either closes the sheet. */}
              <div className="ds-account-actions" onClick={close}>
                <Link className="ds-btn ds-btn-primary" href="/login">
                  <LogIn aria-hidden="true" className="ds-icon" />
                  {t('account.signIn')}
                </Link>
                <WhenSignupOpen>
                  <SignupLink className="ds-btn ds-btn-secondary">{t('account.signUp')}</SignupLink>
                </WhenSignupOpen>
              </div>
            </>
          ) : (
            <div className="ds-account-who">
              <Avatar name={name} />
              <p>{t('account.signedInAs', { name })}</p>
            </div>
          )}
          <Link className="ds-account-row" data-testid="learning-options-link" href="/settings" onClick={close}>
            <SlidersHorizontal aria-hidden="true" className="ds-icon" />
            {t('account.settings')}
          </Link>
          <Link className="ds-account-row" href="/sources" onClick={close}>
            <Info aria-hidden="true" className="ds-icon" />
            {t('account.about')}
          </Link>
          <section aria-labelledby="account-language">
            <h3 className="ds-account-h" id="account-language">{t('account.language')}</h3>
            <FrameLanguage name="sheet-language" />
          </section>
          <section>
            <FrameSupportMode />
          </section>
          <section aria-labelledby="account-appearance">
            <h3 className="ds-account-h" id="account-appearance">{t('account.appearance')}</h3>
            {opened ? <ThemePicker initial={design} /> : null}
          </section>
          <section aria-labelledby="account-sections">
            <h3 className="ds-account-h" id="account-sections">{t('moreSections')}</h3>
            <ul className="ds-account-sections">
              {more.map((item) => {
                const Icon = navIcons[item.name]
                return (
                  <li key={item.href}>
                    <FrameLink className="ds-account-row" href={item.href} onClick={close}>
                      <Icon aria-hidden="true" className="ds-icon" />
                      {nav(item.name)}
                    </FrameLink>
                  </li>
                )
              })}
            </ul>
          </section>
          {name !== null ? (
            <form action={logout}>
              <input name="locale" type="hidden" value={locale} />
              <button className="ds-btn ds-btn-secondary ds-btn-block" data-testid="logout" onClick={signOut.onClick} type="submit">
                <LogOut aria-hidden="true" className="ds-icon" />
                {t('account.signOut')}
              </button>
              {signOut.warning}
            </form>
          ) : null}
        </div>
      </Sheet>
    </Opener>
  )
}

/** The initials `Avatar` shows: the button's name has to hold the text it shows (WCAG 2.5.3). */
const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => [...part][0]?.toUpperCase() ?? '').join('')

/** The avatar button that opens the account sheet; `wide` adds the name beside it, which the sidebar has room for. */
export function AccountButton({ wide = false }: { wide?: boolean }) {
  const t = useTranslations('Frame')
  const { name, open } = use(Opener)
  return (
    <button aria-haspopup="dialog" aria-label={name ? [initialsOf(name), wide ? name : null, t('openAccount')].filter(Boolean).join(' ') : t('openAccount')} className="ds-icon-btn ds-account-btn" onClick={open} type="button">
      {name === null ? <UserRound aria-hidden="true" className="ds-icon" /> : <Avatar name={name} />}
      {/* Words apart, as axe reads the text: a flex box leaves these spaces out of the layout. */}
      {wide && name ? ' ' : null}
      {wide && name ? (
        <span className="ds-account-text">
          {name}{' '}
          <small>{t('openAccount')}</small>
        </span>
      ) : null}
    </button>
  )
}
