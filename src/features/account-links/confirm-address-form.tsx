'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState } from 'react'

import { Button } from '@/components/ui'
import { FormAlert } from '@/features/auth/auth-form-parts'
import { confirmAddress } from './actions'
import { DeadLink } from './dead-link'
import type { ConfirmAddressFormState } from './types'

const initialState: ConfirmAddressFormState = { status: 'idle' }

/** One button: opening the link alone must not confirm anything, as mail scanners open links too. */
export function ConfirmAddressForm({ token }: { token: string }) {
  const locale = useLocale()
  const t = useTranslations('AccountLinks')
  const [state, formAction, pending] = useActionState(confirmAddress, initialState)

  if (state.status === 'dead-link') return <DeadLink kind="confirm-address" />

  return (
    <form action={formAction} className="space-y-5">
      <input name="locale" type="hidden" value={locale} />
      <input name="token" type="hidden" value={token} />

      {state.status === 'failed' ? <FormAlert testId="confirm-address-error">{t('errorFailed')}</FormAlert> : null}

      <Button className="w-full" data-testid="confirm-address-submit" disabled={pending} type="submit">
        {pending ? t('confirmSubmitting') : t('confirmSubmit')}
      </Button>
    </form>
  )
}
