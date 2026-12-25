'use client'

import { useLocale, useTranslations } from 'next-intl'

import { logout } from '@/features/auth/actions'
import { useSignOutGuard } from '@/features/auth/sign-out-button'
import { FlowLink, FlowSubmit } from './flow-parts'

/** The two answers to "sign out?": staying only leads back, confirming ends the session as the plain sign-out does. */
export function SignOutConfirm({ account, home = '/' }: { account: null | number; home?: string }) {
  const locale = useLocale()
  const t = useTranslations('AccountFlow')
  const auth = useTranslations('Auth')
  const { onClick, warning } = useSignOutGuard(account)
  return (
    <form action={logout} className="flow-form">
      <input name="locale" type="hidden" value={locale} />
      <FlowSubmit label={auth('logout')} onClick={onClick} pendingLabel={t('signOutWorking')} testId="sign-out-confirm" />
      {warning}
      <FlowLink href={home} variant="secondary">{t('signOutStay')}</FlowLink>
    </form>
  )
}
