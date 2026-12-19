'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState, useId } from 'react'
import { useFormStatus } from 'react-dom'

import { Button, Input } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { RETURN_PARAMETER } from '@/lib/private-installation/return-address'
import { login } from './actions'
import { FieldError, FormAlert } from './auth-form-parts'
import { loginLock } from './sign-in-rules'
import { SignupLink, WhenSignupOpen } from './signup-link'
import type { AuthFieldErrors, LoginFormState } from './types'

const initialState: LoginFormState = { status: 'idle' }

function SubmitButton() {
  const t = useTranslations('Auth')
  const { pending } = useFormStatus()

  return (
    <Button
      className="w-full"
      data-testid="login-submit"
      disabled={pending}
      type="submit"
    >
      {pending ? t('loginSubmitting') : t('loginSubmit')}
    </Button>
  )
}

/**
 * The sign-in form.
 *
 * A failed sign-in reports one message for the pair rather than naming the
 * field that was wrong: a suspended account, a locked account, an unknown email
 * and a bad password all look the same from here, which is what keeps the form
 * from confirming whether an address is registered.
 */
export function LoginForm({ next, offersReset = false }: {
  /** The page to go to afterwards; the home page without one. */
  next?: string
  /** Whether the site can send a link to set a new password. */
  offersReset?: boolean
}) {
  const locale = useLocale()
  const t = useTranslations('Auth')
  const links = useTranslations('AccountLinks')
  const [state, formAction] = useActionState(login, initialState)
  const baseId = useId()

  const ids = {
    email: `${baseId}-email`,
    emailError: `${baseId}-email-error`,
    password: `${baseId}-password`,
  }

  const fieldErrors: AuthFieldErrors =
    state.status === 'invalid' ? state.fieldErrors : {}
  const values = 'values' in state ? state.values : undefined

  return (
    <form action={formAction} className="space-y-5" data-testid="login-form">
      <input name="locale" type="hidden" value={locale} />
      {next ? <input name={RETURN_PARAMETER} type="hidden" value={next} /> : null}

      {state.status === 'invalid-credentials' ? (
        // The same for every failure, a locked account included: it never says whether the address has an account.
        <FormAlert testId="login-error">
          {t('errorInvalidCredentials')} {t('errorLoginPause', { minutes: loginLock.minutes })}
          {offersReset ? (
            <>
              {' '}
              <Link
                className="font-semibold text-brand-700 underline underline-offset-2 dark:text-brand-300"
                href="/forgot-password"
              >
                {t('newPasswordLink')}
              </Link>
            </>
          ) : null}
        </FormAlert>
      ) : null}

      {state.status === 'rate-limited' ? (
        <FormAlert testId="login-error">{t('errorRateLimited')}</FormAlert>
      ) : null}

      <div>
        <label
          className="mb-2 block text-sm font-semibold text-foreground"
          htmlFor={ids.email}
        >
          {t('emailLabel')}
        </label>
        <Input
          aria-describedby={fieldErrors.email ? ids.emailError : undefined}
          aria-invalid={fieldErrors.email ? true : undefined}
          autoComplete="email"
          defaultValue={values?.email ?? ''}
          id={ids.email}
          name="email"
          required
          type="email"
        />
        {fieldErrors.email ? (
          <FieldError id={ids.emailError} messageKey={fieldErrors.email} />
        ) : null}
      </div>

      <div>
        <label
          className="mb-2 block text-sm font-semibold text-foreground"
          htmlFor={ids.password}
        >
          {t('passwordLabel')}
        </label>
        <Input
          autoComplete="current-password"
          id={ids.password}
          name="password"
          required
          type="password"
        />
        {offersReset ? (
          <p className="mt-2 text-sm">
            <Link
              className="font-semibold text-brand-700 underline underline-offset-2 dark:text-brand-300"
              data-testid="forgot-password-link"
              href="/forgot-password"
            >
              {links('forgotLink')}
            </Link>
          </p>
        ) : null}
      </div>

      <SubmitButton />

      <p className="text-sm text-muted">
        <WhenSignupOpen otherwise={t('invitationOnly')}>
          {t('noAccount')}{' '}
          <SignupLink className="font-semibold text-brand-700 underline underline-offset-2 dark:text-brand-300">
            {t('signupLink')}
          </SignupLink>
        </WhenSignupOpen>
      </p>
    </form>
  )
}
