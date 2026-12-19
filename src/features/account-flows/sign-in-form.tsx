'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState, useId } from 'react'

import { Field, Notice } from '@/components/ds'
import { login } from '@/features/auth/actions'
import { PASSWORD_MAX_LENGTH } from '@/features/auth/constants'
import { loginLock } from '@/features/auth/sign-in-rules'
import { WhenSignupOpen, SignupLink } from '@/features/auth/signup-link'
import type { LoginFormState } from '@/features/auth/types'
import { RETURN_PARAMETER } from '@/lib/private-installation/return-address'
import { ErrorSummary, FlowLink, FlowSubmit } from './flow-parts'

const initialState: LoginFormState = { status: 'idle' }

/**
 * The sign-in form in the new design. Behaviour is the sign-in form's: one message for every failed pair (a lock, a
 * suspended account, an unknown address), the return address kept in the form.
 */
export function SignInForm({ next, offersReset = false }: { next?: string; offersReset?: boolean }) {
  const locale = useLocale()
  const t = useTranslations('Auth')
  const links = useTranslations('AccountLinks')
  const d = useTranslations('Design')
  const [state, formAction] = useActionState(login, initialState)
  const base = useId()
  const emailId = `${base}-email`
  const fieldErrors = state.status === 'invalid' ? state.fieldErrors : {}
  const values = 'values' in state ? state.values : undefined
  const passwordId = `${base}-password`
  const flow = useTranslations('AccountFlow')
  const emailError = fieldErrors.email ? t(fieldErrors.email) : undefined
  // The input takes no more than an account's password may have, so a refused one is a missing one.
  const passwordError = fieldErrors.password ? flow('passwordMissing') : undefined
  const items = [
    ...(emailError ? [{ id: emailId, message: emailError }] : []),
    ...(passwordError ? [{ id: passwordId, message: passwordError }] : []),
  ]

  return (
    <form action={formAction} className="flow-form" data-testid="login-form" noValidate>
      <input name="locale" type="hidden" value={locale} />
      {next ? <input name={RETURN_PARAMETER} type="hidden" value={next} /> : null}

      <ErrorSummary answer={state} items={items} />

      {state.status === 'invalid-credentials' ? (
        // The same for every failure, a locked account included: it never says whether the address has an account.
        <div data-testid="login-error">
          <Notice
            action={offersReset ? <FlowLink href="/forgot-password" variant="standalone">{t('newPasswordLink')}</FlowLink> : undefined}
            tone="danger"
          >
            {t('errorInvalidCredentials')} {t('errorLoginPause', { minutes: loginLock.minutes })}
          </Notice>
        </div>
      ) : null}
      {state.status === 'rate-limited' ? (
        <div data-testid="login-error">
          <Notice tone="warning">{t('errorRateLimited')}</Notice>
        </div>
      ) : null}

      <Field
        autoComplete="username"
        defaultValue={values?.email ?? ''}
        error={emailError}
        id={emailId}
        kind="email"
        label={t('emailLabel')}
        name="email"
        required
      />
      <Field
        autoComplete="current-password"
        error={passwordError}
        id={passwordId}
        kind="password"
        label={t('passwordLabel')}
        maxLength={PASSWORD_MAX_LENGTH}
        name="password"
        required
        showLabel={d('showPassword')}
      />
      {offersReset ? (
        <p>
          <FlowLink data-testid="forgot-password-link" href="/forgot-password" variant="standalone">{links('forgotLink')}</FlowLink>
        </p>
      ) : null}

      <FlowSubmit label={t('loginSubmit')} pendingLabel={t('loginSubmitting')} testId="login-submit" />

      <p className="flow-aside">
        <WhenSignupOpen otherwise={t('invitationOnly')}>
          {t('noAccount')} <SignupLink className="flow-link">{t('signupLink')}</SignupLink>
        </WhenSignupOpen>
      </p>
    </form>
  )
}
