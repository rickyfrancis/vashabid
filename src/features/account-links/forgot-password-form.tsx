'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState, useId } from 'react'

import { Button, Input } from '@/components/ui'
import { FieldError } from '@/features/auth/auth-form-parts'
import { Link } from '@/features/i18n/navigation'
import { requestPasswordReset } from './actions'
import { textLink } from './styles'
import type { ForgotPasswordFormState } from './types'

const initialState: ForgotPasswordFormState = { status: 'idle' }

/** Asks for the address. What it says afterwards is the same whether the address has an account or not. */
export function ForgotPasswordForm() {
  const locale = useLocale()
  const t = useTranslations('AccountLinks')
  const auth = useTranslations('Auth')
  const [state, formAction, pending] = useActionState(requestPasswordReset, initialState)
  const id = useId()
  const invalid = state.status === 'invalid'

  return (
    <form action={formAction} className="space-y-5" data-testid="forgot-password-form">
      <input name="locale" type="hidden" value={locale} />

      {/* There from the start, so that a screen reader says what appears in it. */}
      <div role="status">
        {state.status === 'sent' ? (
          <div className="space-y-3 text-sm leading-6 text-foreground" data-testid="forgot-password-sent">
            <p className="break-words font-semibold">{t('forgotSent', { email: state.email })}</p>
            <p className="text-muted">{t('forgotSentHelp')}</p>
          </div>
        ) : null}
      </div>

      {state.status === 'sent' ? null : (
        <>
          <div>
            <label className="mb-2 block text-sm font-semibold text-foreground" htmlFor={id}>
              {auth('emailLabel')}
            </label>
            <Input
              aria-describedby={invalid ? `${id}-error` : undefined}
              aria-invalid={invalid ? true : undefined}
              autoComplete="email"
              defaultValue={invalid ? state.email : ''}
              id={id}
              name="email"
              required
              type="email"
            />
            {invalid ? <FieldError id={`${id}-error`} messageKey="errorEmailInvalid" /> : null}
          </div>

          <Button className="w-full" data-testid="forgot-password-submit" disabled={pending} type="submit">
            {pending ? t('forgotSubmitting') : t('forgotSubmit')}
          </Button>
        </>
      )}

      <p className="text-sm">
        <Link className={textLink} href="/login">
          {t('backToLogin')}
        </Link>
      </p>
    </form>
  )
}
