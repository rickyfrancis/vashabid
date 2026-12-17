import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { AccountDeletedNotice } from '@/features/account/account-deleted-notice'
import { AuthPageContent } from '@/features/auth/auth-page-content'
import { getSession } from '@/features/auth/session.server'
import { landingPage } from '@/features/exam-pages/landing.server'
import type { Locale } from '@/features/i18n/types'
import { RETURN_PARAMETER, returnAddress } from '@/lib/private-installation'

type LoginPageProps = {
  params: Promise<{ locale: Locale }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export async function generateMetadata({
  params,
}: Pick<LoginPageProps, 'params'>): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Auth' })

  return { description: t('loginDescription'), title: t('loginTitle') }
}

export default async function LoginPage({ params, searchParams }: LoginPageProps) {
  const { locale } = await params
  const { account, [RETURN_PARAMETER]: wanted } = await searchParams
  const next = returnAddress(wanted)

  const session = await getSession()
  if (session) redirect(next ?? (await landingPage(session.user, locale)))

  return (
    <>
      {account === 'deleted' ? <AccountDeletedNotice /> : null}
      <AuthPageContent locale={locale} next={next ?? undefined} variant="login" />
    </>
  )
}
