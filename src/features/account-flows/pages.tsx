import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { buttonClass } from '@/components/ds'
import { AccountLinkService } from '@/features/account-links/service'
import type { LinkKind } from '@/features/account-links/kinds'
import { hasFeature } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import type { Session } from '@/features/auth/types'
import type { Locale } from '@/features/i18n/types'
import type { LearningSetup } from '@/features/learning-options/options'
import { parseEmailSettings } from '@/lib/email'
import { RETURN_PARAMETER, isSignupOpen } from '@/lib/private-installation'
import { ConfirmAddressFlowForm } from './confirm-address-form'
import { DeadLinkNotice } from './dead-link-notice'
import { FlowCard, FlowLink } from './flow-parts'
import { ForgotPasswordFlowForm } from './forgot-password-form'
import { NewPasswordFlowForm } from './new-password-form'
import { OnboardingFlowForm } from './onboarding-flow-form'
import { SignInForm } from './sign-in-form'
import { SignOutConfirm } from './sign-out-confirm'
import { SignUpForm } from './sign-up-form'

/** Sign-in or sign-up, in the new design. Where accounts are by invitation, sign-up says so and leads to sign-in. */
export async function SignInPage({ locale, next, variant }: { locale: Locale; next?: string; variant: 'sign-in' | 'sign-up' }) {
  const t = await getTranslations({ locale, namespace: 'Auth' })
  if (variant === 'sign-up' && !isSignupOpen()) {
    return (
      <FlowCard description={t('invitationOnly')} title={t('invitationOnlyTitle')}>
        <FlowLink className={buttonClass({ block: true, size: 'lg' })} data-testid="signup-closed" href="/login">{t('loginLink')}</FlowLink>
      </FlowCard>
    )
  }
  return variant === 'sign-up' ? (
    <FlowCard description={t('signupDescription')} title={t('signupTitle')}><SignUpForm /></FlowCard>
  ) : (
    <FlowCard description={t('loginDescription')} title={t('loginTitle')}>
      <SignInForm next={next} offersReset={parseEmailSettings() !== null} />
    </FlowCard>
  )
}

export async function ForgotPasswordPage({ locale }: { locale: Locale }) {
  if (!parseEmailSettings()) notFound()
  const t = await getTranslations({ locale, namespace: 'AccountLinks' })
  return (
    <FlowCard description={t('forgotDescription')} title={t('forgotTitle')}>
      <ForgotPasswordFlowForm />
    </FlowCard>
  )
}

const after = {
  'confirm-address': { href: () => '/', label: 'continue', key: 'confirm', testId: 'confirm-address-done' },
  invitation: {
    href: (locale: Locale) => `/login?${RETURN_PARAMETER}=${encodeURIComponent(`/${locale}/onboarding`)}`,
    label: 'signIn',
    key: 'invite',
    testId: 'invitation-done',
  },
  'reset-password': { href: () => '/login', label: 'signIn', key: 'reset', testId: 'new-password-done' },
} as const

/** The page a link from an email opens, in the new design: a form while the link works, else what to do next. */
export async function LinkPage({ done, kind, locale, token }: { done: boolean; kind: LinkKind; locale: Locale; token: string }) {
  if (!parseEmailSettings()) notFound()
  const t = await getTranslations({ locale, namespace: 'AccountLinks' })
  const { href, key, label, testId } = after[kind]
  if (done) {
    return (
      <FlowCard description={t(`${key}DoneDescription`)} title={t(`${key}DoneTitle`)}>
        <FlowLink className={buttonClass({ block: true, size: 'lg' })} data-testid={testId} href={href(locale)}>{t(label)}</FlowLink>
      </FlowCard>
    )
  }
  const [works, session] = await Promise.all([new AccountLinkService().linkWorks(kind, token), getSession()])
  const form = kind === 'confirm-address' ? <ConfirmAddressFlowForm token={token} /> : <NewPasswordFlowForm kind={kind} signedInAs={session?.user.displayName} token={token} />
  return (
    <FlowCard description={t(`${key}Description`)} title={t(`${key}Title`)}>
      {works ? form : <DeadLinkNotice kind={kind} />}
    </FlowCard>
  )
}

export async function OnboardingPage({ batches, learning, locale, session }: { batches: readonly number[]; learning: LearningSetup; locale: Locale; session: Session }) {
  const t = await getTranslations({ locale, namespace: 'Onboarding' })
  return (
    <FlowCard description={t('description')} title={t('title')} wide>
      <OnboardingFlowForm
        batches={batches}
        defaults={{
          germanLevel: session.profile?.germanLevel,
          learningGoal: session.profile?.learningGoal ?? (hasFeature(session.user, 'exam') ? 'exam' : undefined),
          primarySupportLanguage: session.profile?.primarySupportLanguage,
          secondarySupportLanguage: session.profile?.secondarySupportLanguage,
        }}
        learning={learning}
      />
    </FlowCard>
  )
}

export async function SignOutPage({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: 'AccountFlow' })
  return (
    <FlowCard description={t('signOutText')} title={t('signOutTitle')}>
      <SignOutConfirm />
    </FlowCard>
  )
}
