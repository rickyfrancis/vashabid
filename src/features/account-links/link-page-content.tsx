import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { buttonStyles } from '@/components/ui'
import { AuthPageFrame } from '@/features/auth/auth-page-frame'
import { getSession } from '@/features/auth/session.server'
import { Link } from '@/features/i18n/navigation'
import type { Locale } from '@/features/i18n/types'
import { parseEmailSettings } from '@/lib/email'
import { RETURN_PARAMETER } from '@/lib/private-installation'
import { ConfirmAddressForm } from './confirm-address-form'
import { DeadLink } from './dead-link'
import type { LinkKind } from './kinds'
import { NewPasswordForm } from './new-password-form'
import { AccountLinkService } from './service'

const pages = {
  'confirm-address': { after: () => '/', afterLabel: 'continue', key: 'confirm', testId: 'confirm-address-done' },
  // What a person says about their learning after signing up, an invited one says after their first sign-in.
  invitation: {
    after: (locale: Locale) => `/login?${RETURN_PARAMETER}=${encodeURIComponent(`/${locale}/onboarding`)}`,
    afterLabel: 'signIn',
    key: 'invite',
    testId: 'invitation-done',
  },
  'reset-password': { after: () => '/login', afterLabel: 'signIn', key: 'reset', testId: 'new-password-done' },
} as const

/**
 * The page a link from an email opens: a form with a button while the link works, else what to do next. Opening it only
 * looks. Once the link has done its work, the same page says so, at an address without the token.
 */
export async function LinkPageContent({ done, kind, locale, token }: { done: boolean; kind: LinkKind; locale: Locale; token: string }) {
  if (!parseEmailSettings()) notFound()
  const t = await getTranslations({ locale, namespace: 'AccountLinks' })
  const { after, afterLabel, key, testId } = pages[kind]

  if (done) {
    return (
      <AuthPageFrame description={t(`${key}DoneDescription`)} title={t(`${key}DoneTitle`)}>
        <Link className={buttonStyles({ className: 'w-full' })} data-testid={testId} href={after(locale)}>
          {t(afterLabel)}
        </Link>
      </AuthPageFrame>
    )
  }

  const service = new AccountLinkService()
  // A link that sets a password signs in, so its page says for which account; a dead link names none (#170).
  const [works, session, address] = await Promise.all([
    service.linkWorks(kind, token),
    getSession(),
    kind === 'confirm-address' ? null : service.addressOf(kind, token),
  ])
  const form = kind === 'confirm-address' ? <ConfirmAddressForm token={token} /> : <NewPasswordForm address={address ?? undefined} kind={kind} signedInAs={session?.user.displayName} token={token} />
  return (
    <AuthPageFrame description={t(`${key}Description`)} title={t(`${key}Title`)}>
      {works ? form : <DeadLink kind={kind} />}
    </AuthPageFrame>
  )
}
