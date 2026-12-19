'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useState } from 'react'

import { Button, Dialog } from '@/components/ds'
import { logout } from '@/features/auth/actions'
import { FlowSubmit } from './flow-parts'

/** A button that asks before it signs out: staying changes nothing, confirming ends the session as the plain sign-out does. */
export function SignOutConfirm({ variant = 'secondary' }: { variant?: 'quiet' | 'secondary' }) {
  const locale = useLocale()
  const t = useTranslations('AccountFlow')
  const auth = useTranslations('Auth')
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button data-testid="sign-out-open" onClick={() => setOpen(true)} variant={variant}>{auth('logout')}</Button>
      <Dialog
        actions={
          <>
            <Button onClick={() => setOpen(false)} variant="secondary">{t('signOutStay')}</Button>
            <form action={logout}>
              <input name="locale" type="hidden" value={locale} />
              <FlowSubmit label={auth('logout')} pendingLabel={t('signOutWorking')} testId="logout" />
            </form>
          </>
        }
        onClose={() => setOpen(false)}
        open={open}
        title={t('signOutTitle')}
      >
        {t('signOutText')}
      </Dialog>
    </>
  )
}
