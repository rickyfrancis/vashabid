import { getTranslations } from 'next-intl/server'

import { buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import type { Locale } from '@/features/i18n/types'
import { parseEmailSettings } from '@/lib/email'
import { isSignupOpen } from '@/lib/private-installation'
import { AuthPageFrame } from './auth-page-frame'
import { LoginForm } from './login-form'
import { SignupForm } from './signup-form'

export async function AuthPageContent({
  locale,
  next,
  variant,
}: {
  locale: Locale
  /** Where the person goes after signing in. */
  next?: string
  variant: 'login' | 'signup'
}) {
  const t = await getTranslations({ locale, namespace: 'Auth' })

  if (variant === 'signup' && !isSignupOpen()) {
    return (
      <AuthPageFrame description={t('invitationOnly')} title={t('invitationOnlyTitle')}>
        <Link className={buttonStyles({ className: 'w-full' })} data-testid="signup-closed" href="/login">
          {t('loginLink')}
        </Link>
      </AuthPageFrame>
    )
  }

  return variant === 'signup' ? (
    <AuthPageFrame description={t('signupDescription')} title={t('signupTitle')}>
      <SignupForm />
    </AuthPageFrame>
  ) : (
    <AuthPageFrame description={t('loginDescription')} title={t('loginTitle')}>
      <LoginForm next={next} offersReset={parseEmailSettings() !== null} />
    </AuthPageFrame>
  )
}
