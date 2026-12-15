import { getTranslations } from 'next-intl/server'

import type { Locale } from '@/features/i18n/types'
import { parseEmailSettings } from '@/lib/email'
import { AuthPageFrame } from './auth-page-frame'
import { LoginForm } from './login-form'
import { SignupForm } from './signup-form'

export async function AuthPageContent({
  locale,
  variant,
}: {
  locale: Locale
  variant: 'login' | 'signup'
}) {
  const t = await getTranslations({ locale, namespace: 'Auth' })

  return variant === 'signup' ? (
    <AuthPageFrame description={t('signupDescription')} title={t('signupTitle')}>
      <SignupForm />
    </AuthPageFrame>
  ) : (
    <AuthPageFrame description={t('loginDescription')} title={t('loginTitle')}>
      <LoginForm offersReset={parseEmailSettings() !== null} />
    </AuthPageFrame>
  )
}
