import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { AuthPageContent } from '@/features/auth/auth-page-content'
import { newDesign } from '@/features/design/rollout.server'
import { SignInPage } from '@/features/account-flows/pages'
import { getSession } from '@/features/auth/session.server'
import { landingPage } from '@/features/exams/start-page'
import type { Locale } from '@/features/i18n/types'
import { isSignupOpen } from '@/lib/private-installation'

type SignupPageProps = {
  params: Promise<{ locale: Locale }>
}

export async function generateMetadata({
  params,
}: SignupPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Auth' })

  return isSignupOpen()
    ? { description: t('signupDescription'), title: t('signupTitle') }
    : { description: t('invitationOnly'), title: t('invitationOnlyTitle') }
}

export default async function SignupPage({ params }: SignupPageProps) {
  const { locale } = await params

  // Route protection lives here rather than in `proxy.ts`: the proxy is
  // deliberately just locale routing, and verifying a Payload token in that
  // context is awkward when the page can simply ask.
  const session = await getSession()
  if (session) redirect(landingPage(session.user, locale))

  if (await newDesign('frame', null)) return <SignInPage locale={locale} variant="sign-up" />
  return <AuthPageContent locale={locale} variant="signup" />
}
