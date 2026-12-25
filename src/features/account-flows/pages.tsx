import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { AccountLinkService } from '@/features/account-links/service'
import type { LinkKind } from '@/features/account-links/kinds'
import { donePages } from '@/features/account-links/link-texts'
import { getSession } from '@/features/auth/session.server'
import { startPageHref } from '@/features/exams/start-page'
import type { Locale } from '@/features/i18n/types'
import { parseEmailSettings } from '@/lib/email'
import { isSignupOpen } from '@/lib/private-installation'
import { ConfirmAddressFlowForm } from './confirm-address-form'
import { DeadLinkNotice } from './dead-link-notice'
import { DeletedNotice, FlowCard, FlowLink } from './flow-parts'
import { ForgotPasswordFlowForm } from './forgot-password-form'
import { NewPasswordFlowForm } from './new-password-form'
import { SignInForm } from './sign-in-form'
import { SignOutConfirm } from './sign-out-confirm'
import { SignUpForm } from './sign-up-form'

/** Sign-in or sign-up, in the new design. Where accounts are by invitation, sign-up says so and leads to sign-in. */
export async function SignInPage({ deleted, locale, next, variant }: { deleted?: boolean; locale: Locale; next?: string; variant: 'sign-in' | 'sign-up' }) {
  const t = await getTranslations({ locale, namespace: 'Auth' })
  if (variant === 'sign-up' && !isSignupOpen()) {
    return (
      <FlowCard description={t('invitationOnly')} side title={t('invitationOnlyTitle')}>
        <FlowLink data-testid="signup-closed" href="/login" variant="primary">{t('loginLink')}</FlowLink>
      </FlowCard>
    )
  }
  return variant === 'sign-up' ? (
    <FlowCard description={t('signupDescription')} side title={t('signupTitle')}><SignUpForm /></FlowCard>
  ) : (
    <FlowCard description={t('loginDescription')} side title={t('loginTitle')}>
      {deleted ? <DeletedNotice /> : null}
      <SignInForm next={next} offersReset={parseEmailSettings() !== null} />
    </FlowCard>
  )
}

export async function ForgotPasswordPage({ locale }: { locale: Locale }) {
  if (!parseEmailSettings()) notFound()
  const t = await getTranslations({ locale, namespace: 'AccountLinks' })
  return (
    <FlowCard description={t('forgotDescription')} side title={t('forgotTitle')}>
      <ForgotPasswordFlowForm />
    </FlowCard>
  )
}

/** The page a link from an email opens, in the new design: a form while the link works, else what to do next. */
export async function LinkPage({ done, kind, locale, token }: { done: boolean; kind: LinkKind; locale: Locale; token: string }) {
  if (!parseEmailSettings()) notFound()
  const t = await getTranslations({ locale, namespace: 'AccountLinks' })
  const { after, afterLabel, key, testId } = donePages[kind]
  if (done) {
    return (
      <FlowCard description={t(`${key}DoneDescription`)} side title={t(`${key}DoneTitle`)}>
        <FlowLink data-testid={testId} href={after(locale)} variant="primary">{t(afterLabel)}</FlowLink>
      </FlowCard>
    )
  }
  const service = new AccountLinkService()
  // A link that sets a password signs in, so its page says for which account; a dead link names none.
  const [works, session, address] = await Promise.all([
    service.linkWorks(kind, token),
    getSession(),
    kind === 'confirm-address' ? null : service.addressOf(kind, token),
  ])
  const form = kind === 'confirm-address' ? <ConfirmAddressFlowForm token={token} /> : <NewPasswordFlowForm address={address ?? undefined} kind={kind} signedInAs={session?.user.displayName} token={token} />
  return (
    <FlowCard description={t(`${key}Description`)} side title={t(`${key}Title`)}>
      {works ? form : <DeadLinkNotice kind={kind} />}
    </FlowCard>
  )
}

export async function SignOutPage({ locale }: { locale: Locale }) {
  const [t, session] = await Promise.all([getTranslations({ locale, namespace: 'AccountFlow' }), getSession()])
  return (
    <FlowCard description={t('signOutText')} footer={false} title={t('signOutTitle')}>
      <SignOutConfirm account={session ? Number(session.user.id) : null} home={startPageHref(session?.user)} />
    </FlowCard>
  )
}
