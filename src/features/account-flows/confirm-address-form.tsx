'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState } from 'react'

import { Notice } from '@/components/ds'
import { confirmAddress } from '@/features/account-links/actions'
import type { ConfirmAddressFormState } from '@/features/account-links/types'
import { DeadLinkNotice } from './dead-link-notice'
import { FlowSubmit } from './flow-parts'

const initialState: ConfirmAddressFormState = { status: 'idle' }

/** One button: opening the link alone must not confirm anything, as mail scanners open links too. */
export function ConfirmAddressFlowForm({ token }: { token: string }) {
  const locale = useLocale()
  const t = useTranslations('AccountLinks')
  const [state, formAction] = useActionState(confirmAddress, initialState)
  if (state.status === 'dead-link') return <DeadLinkNotice arrived kind="confirm-address" />
  return (
    <form action={formAction} className="flow-form">
      <input name="locale" type="hidden" value={locale} />
      <input name="token" type="hidden" value={token} />
      {state.status === 'failed' ? <div data-testid="confirm-address-error"><Notice tone="warning">{t('errorFailed')}</Notice></div> : null}
      <FlowSubmit label={t('confirmSubmit')} pendingLabel={t('confirmSubmitting')} testId="confirm-address-submit" />
    </form>
  )
}
