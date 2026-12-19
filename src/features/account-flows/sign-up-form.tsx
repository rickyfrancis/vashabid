'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState, useId } from 'react'

import { Field, Notice } from '@/components/ds'
import { signup } from '@/features/auth/actions'
import { Honeypot } from '@/features/auth/auth-form-parts'
import { HONEYPOT_FIELD } from '@/features/auth/constants'
import type { SignupFormState } from '@/features/auth/types'
import { ErrorSummary, FlowLink, FlowSubmit, type SummaryItem } from './flow-parts'

const initialState: SignupFormState = { status: 'idle' }

/** The sign-up form in the new design: what was typed comes back after a refusal, the password does not. */
export function SignUpForm() {
  const locale = useLocale()
  const t = useTranslations('Auth')
  const d = useTranslations('Design')
  const [state, formAction] = useActionState(signup, initialState)
  const base = useId()
  const ids = { displayName: `${base}-name`, email: `${base}-email`, password: `${base}-password` }
  const errors = state.status === 'invalid' ? state.fieldErrors : {}
  const values = 'values' in state ? state.values : undefined
  const message = (field: 'displayName' | 'email' | 'password') => (errors[field] ? t(errors[field]) : undefined)
  const items: SummaryItem[] = (['displayName', 'email', 'password'] as const).flatMap((field) => {
    const text = message(field)
    return text ? [{ id: ids[field], message: text }] : []
  })

  return (
    <form action={formAction} className="flow-form" data-testid="signup-form" noValidate>
      <input name="locale" type="hidden" value={locale} />
      <Honeypot id={`${base}-website`} name={HONEYPOT_FIELD} />
      <ErrorSummary answer={state} items={items} />
      {state.status === 'rate-limited' ? (
        <div data-testid="signup-error"><Notice tone="warning">{t('errorRateLimited')}</Notice></div>
      ) : null}

      <Field autoComplete="nickname" defaultValue={values?.displayName ?? ''} error={message('displayName')} hint={t('displayNameHint')} id={ids.displayName} label={t('displayNameLabel')} name="displayName" required />
      <Field autoComplete="username" defaultValue={values?.email ?? ''} error={message('email')} id={ids.email} kind="email" label={t('emailLabel')} name="email" required />
      <Field autoComplete="new-password" error={message('password')} hideLabel={d('hidePassword')} hint={t('passwordHint')} id={ids.password} kind="password" label={t('passwordLabel')} name="password" required showLabel={d('showPassword')} />

      <p className="flow-aside">
        {t.rich('signupTerms', {
          privacy: (text) => <FlowLink href="/privacy">{text}</FlowLink>,
          terms: (text) => <FlowLink href="/terms">{text}</FlowLink>,
        })}
      </p>
      <FlowSubmit label={t('signupSubmit')} pendingLabel={t('signupSubmitting')} testId="signup-submit" />
      <p className="flow-aside">
        {t('haveAccount')} <FlowLink href="/login">{t('loginLink')}</FlowLink>
      </p>
    </form>
  )
}
