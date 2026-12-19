'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState, useCallback, useId } from 'react'

import { Field } from '@/components/ds'
import { requestPasswordReset } from '@/features/account-links/actions'
import type { ForgotPasswordFormState } from '@/features/account-links/types'
import { ErrorSummary, FlowLink, FlowSubmit } from './flow-parts'

const initialState: ForgotPasswordFormState = { status: 'idle' }

/** Asks for the address. What it says afterwards is the same whether the address has an account or not. */
export function ForgotPasswordFlowForm() {
  const locale = useLocale()
  const t = useTranslations('AccountLinks')
  const auth = useTranslations('Auth')
  const [state, formAction] = useActionState(requestPasswordReset, initialState)
  const id = useId()
  // The confirmation takes the place of the form, so the focus goes with it.
  const sent = useCallback((node: HTMLDivElement | null) => node?.focus(), [])
  const invalid = state.status === 'invalid'
  const error = invalid ? auth('errorEmailInvalid') : undefined

  return (
    <form action={formAction} className="flow-form" data-testid="forgot-password-form" noValidate>
      <input name="locale" type="hidden" value={locale} />
      <ErrorSummary answer={state} items={error ? [{ id, message: error }] : []} />
      {/* There from the start, so that a screen reader says what appears in it. */}
      <div role="status">
        {state.status === 'sent' ? (
          <div className="flow-sent" data-testid="forgot-password-sent" ref={sent} tabIndex={-1}>
            <p className="flow-strong">{t('forgotSent', { email: state.email })}</p>
            <p>{t('forgotSentHelp')}</p>
          </div>
        ) : null}
      </div>
      {state.status === 'sent' ? null : (
        <>
          <Field autoComplete="username" defaultValue={invalid ? state.email : ''} error={error} id={id} kind="email" label={auth('emailLabel')} name="email" required />
          <FlowSubmit label={t('forgotSubmit')} pendingLabel={t('forgotSubmitting')} testId="forgot-password-submit" />
        </>
      )}
      <p className="flow-aside">
        <FlowLink href="/login">{t('backToLogin')}</FlowLink>
      </p>
    </form>
  )
}
