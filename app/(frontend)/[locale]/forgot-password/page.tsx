import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { newDesign } from '@/features/design/rollout.server'
import { ForgotPasswordPage as NewForgotPasswordPage } from '@/features/account-flows/pages'
import { ForgotPasswordForm } from '@/features/account-links/forgot-password-form'
import { AuthPageFrame } from '@/features/auth/auth-page-frame'
import type { Locale } from '@/features/i18n/types'
import { parseEmailSettings } from '@/lib/email'

type ForgotPasswordPageProps = {
  params: Promise<{ locale: Locale }>
}

export async function generateMetadata({ params }: ForgotPasswordPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'AccountLinks' })
  return { description: t('forgotDescription'), title: t('forgotTitle') }
}

export default async function ForgotPasswordPage({ params }: ForgotPasswordPageProps) {
  if (!parseEmailSettings()) notFound()
  const { locale } = await params
  if (await newDesign('frame')) return <NewForgotPasswordPage locale={locale} />
  const t = await getTranslations({ locale, namespace: 'AccountLinks' })

  return (
    <AuthPageFrame description={t('forgotDescription')} title={t('forgotTitle')}>
      <ForgotPasswordForm />
    </AuthPageFrame>
  )
}
