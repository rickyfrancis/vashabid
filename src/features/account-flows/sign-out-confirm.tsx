'use client'

import { useLocale, useTranslations } from 'next-intl'

import { buttonClass } from '@/components/ds'
import { logout } from '@/features/auth/actions'
import { FlowLink, FlowSubmit } from './flow-parts'

/** The two answers to "sign out?": staying only leads back, confirming ends the session as the plain sign-out does. */
export function SignOutConfirm() {
  const locale = useLocale()
  const t = useTranslations('AccountFlow')
  const auth = useTranslations('Auth')
  return (
    <form action={logout} className="flow-form">
      <input name="locale" type="hidden" value={locale} />
      <FlowSubmit label={auth('logout')} pendingLabel={t('signOutWorking')} testId="sign-out-confirm" />
      <FlowLink className={buttonClass({ block: true, size: 'lg', variant: 'secondary' })} href="/">{t('signOutStay')}</FlowLink>
    </form>
  )
}
