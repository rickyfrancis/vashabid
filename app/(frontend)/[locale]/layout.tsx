import type { Metadata, Viewport } from 'next'
import {
  Geist,
  Geist_Mono,
  Newsreader,
  Noto_Sans_Bengali,
  Noto_Serif_Bengali,
} from 'next/font/google'
import { notFound } from 'next/navigation'
import { hasLocale, NextIntlClientProvider } from 'next-intl'
import { getMessages, getTranslations } from 'next-intl/server'
import { AppShell } from '@/components/layout'
import { ConfirmAddressReminder } from '@/features/account-links/confirm-address-reminder'
import { hasExam } from '@/features/account-features/features'
import { ForgetOldLetters } from '@/features/exam-area/writing/forget-old-letters'
import { persistSupportMode } from '@/features/auth/actions'
import { SessionEndBoundary } from '@/features/auth/session-end-boundary'
import { RenewSession } from '@/features/auth/renew-session'
import { landingPage, startPageHref } from '@/features/exams/start-page'
import { getSession, sessionEnd, isSessionDueForRenewal } from '@/features/auth/session.server'
import { themeBootScript } from '@/features/design/boot-script'
import { fontFilesFor, fontUrl } from '@/features/design/fonts'
import { cspNonce } from '@/features/design/nonce.server'
import { themeBarColour, themeFlags } from '@/features/design/preferences'
import { getDesignState } from '@/features/design/preferences.server'
import { anyNewDesign, newDesign } from '@/features/design/rollout.server'
import { FrameShell, FrameSwitch } from '@/components/frame'
import { SignupProvider } from '@/features/auth/signup-link'
import { clientMessages } from '@/features/i18n/client-messages'
import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
import { getInitialSupportMode } from '@/features/i18n/support-mode.server'
import { routing } from '@/features/i18n/routing'
import { accountMarker } from '@/features/installable-app/account-marker'
import { AccountStamp } from '@/features/installable-app/account-stamp'
import { AppRuntime } from '@/features/installable-app/app-runtime'
import { examsOf } from '@/features/account-features/features'
import { OnScreen } from '@/features/native-navigation/on-screen'
import { SeenPages } from '@/features/native-navigation/seen-pages'
import type { Locale } from '@/features/i18n/types'
import { parseEmailSettings } from '@/lib/email'
import { isSignupOpen } from '@/lib/private-installation'
import '../globals.css'

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
})

// Only the Latin fonts that every page uses are preloaded; these load when their letters are shown, as on Bangla pages.
const geistMono = Geist_Mono({
  preload: false,
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

const notoSansBengali = Noto_Sans_Bengali({
  preload: false,
  variable: '--font-bangla',
  subsets: ['bengali', 'latin'],
  weight: 'variable',
})

const newsreader = Newsreader({
  variable: '--font-newsreader',
  subsets: ['latin'],
  weight: 'variable',
})

const notoSerifBengali = Noto_Serif_Bengali({
  preload: false,
  variable: '--font-bangla-display',
  subsets: ['bengali', 'latin'],
  weight: 'variable',
})

type LocaleLayoutProps = {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}

/**
 * Every page reads the learner, the cookies or the database, so none is prerendered. Saying so keeps `next build` from
 * trying, which would need a database: the container image is built without one.
 */
export const dynamic = 'force-dynamic'

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}

/** `cover`: the installed app (#169) uses the whole screen; the page keeps clear of notches with safe-area padding. */
export const viewport: Viewport = { viewportFit: 'cover' }

export async function generateMetadata({
  params,
}: LocaleLayoutProps): Promise<Metadata> {
  const { locale } = await params

  if (!hasLocale(routing.locales, locale)) return {}

  const t = await getTranslations({ locale, namespace: 'Metadata' })
  return {
    title: t('title'),
    description: t('description'),
    appleWebApp: { capable: true, statusBarStyle: 'default', title: 'Vashabid' },
    icons: {
      apple: '/icons/apple-touch-icon.png',
      icon: [
        { type: 'image/svg+xml', url: '/icons/icon.svg' },
        { sizes: '32x32', type: 'image/png', url: '/icons/favicon-32.png' },
      ],
    },
    manifest: '/manifest.webmanifest',
  }
}

export default async function LocaleLayout({
  children,
  params,
}: LocaleLayoutProps) {
  const { locale } = await params

  if (!hasLocale(routing.locales, locale)) notFound()

  const typedLocale = locale as Locale
  // The session is resolved first because it decides the support mode: a
  // signed-in learner's stored preference outranks the anonymous cookie.
  const session = await getSession()
  const start = session ? landingPage(session.user, typedLocale) : undefined
  const [messages, initialSupportMode, renewsSession, designState, nonce, showsNewDesign, showsFrame] = await Promise.all([
    getMessages({ locale: typedLocale }),
    getInitialSupportMode(typedLocale, session?.user.supportMode),
    session ? isSessionDueForRenewal() : false,
    getDesignState(),
    cspNonce(),
    anyNewDesign(),
    newDesign('frame', session?.user ?? null),
  ])
  // Where the logo leads (#213).
  const home = startPageHref(session?.user)
  // "System" is resolved before first paint by the script in the head; until then the page guesses light.
  const design = designState.preferences
  const paintedMode = design.mode === 'dark' ? 'dark' : 'light'
  // Today's interface carries none of this: the attributes, the colour of the browser bar and the script are for
  // whoever is shown the new design (admins, and learners and visitors once an area is on).
  const designAttributes = showsNewDesign
    ? {
        'data-dialog-style': themeFlags[design.theme].dialogStyle,
        'data-mode': paintedMode,
        'data-mode-pref': design.mode,
        'data-text-size': design.textSize,
        'data-theme': design.theme,
        'data-title-style': themeFlags[design.theme].titleStyle,
      }
    : {}

  return (
    <html
      lang={typedLocale}
      data-scroll-behavior="smooth"
      className={`${geistSans.variable} ${geistMono.variable} ${newsreader.variable} ${notoSansBengali.variable} ${notoSerifBengali.variable} h-full antialiased`}
      {...designAttributes}
      suppressHydrationWarning
    >
      {showsNewDesign ? (
        <head>
          <meta content={themeBarColour(design.theme, paintedMode)} name="theme-color" />
          {/* Only the active theme's fonts, and in the head itself: `ReactDOM.preload` here reaches the browser with the
              page's data, after the text is up, which then jumps as the font arrives (#187). */}
          {fontFilesFor(design.theme, typedLocale).map((file) => (
            <link as="font" crossOrigin="anonymous" href={fontUrl(file)} key={file} rel="preload" type="font/woff2" />
          ))}
          <script
            dangerouslySetInnerHTML={{ __html: themeBootScript(design, { syncCookies: designState.syncCookies }) }}
            nonce={nonce}
          />
        </head>
      ) : null}
      <body className="flex min-h-full flex-col">
        <ForgetOldLetters />
        {renewsSession ? <RenewSession locale={typedLocale} /> : null}
        <NextIntlClientProvider locale={typedLocale} messages={clientMessages(messages)}>
          <SeenPages account={accountMarker(session?.user.id ?? null)} />
          {/* Whatever page is opened first, what ran out while nobody looked is handed in (#221). */}
          {session && examsOf(session.user).length > 0 ? <OnScreen /> : null}
          {/*
            Keyed by the resolved mode as well as the locale. The provider seeds
            `useState` from `initialMode`, which React then ignores on
            re-render, so without the mode in the key a preference changed on
            the server — by finishing onboarding — would not reach the switcher
            until a full page load.
          */}
          <SupportModeProvider
            initialMode={initialSupportMode}
            key={`${typedLocale}:${initialSupportMode}`}
            persist={session ? persistSupportMode : undefined}
          >
            <SignupProvider open={isSignupOpen()}>
              <AccountStamp home={start} marker={accountMarker(session?.user.id ?? null)} until={session ? await sessionEnd() : 0} />
              <AppRuntime account={accountMarker(session?.user.id ?? null)} home={start}>
              <SessionEndBoundary>
                {(() => {
                  const notice =
                    session && !session.user.addressConfirmed && parseEmailSettings() ? (
                      <ConfirmAddressReminder email={session.user.email} />
                    ) : null
                  if (!showsFrame) {
                    return (
                      <AppShell home={home} notice={notice} session={session}>
                        {children}
                      </AppShell>
                    )
                  }
                  return (
                    <FrameSwitch
                      bare={children}
                      framed={
                        <FrameShell design={design} home={home} notice={notice} user={session ? { accountStatus: session.user.accountStatus, displayName: session.user.displayName, exams: session.user.exams } : null}>
                          {children}
                        </FrameShell>
                      }
                    />
                  )
                })()}
              </SessionEndBoundary>
              </AppRuntime>
            </SignupProvider>
          </SupportModeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
