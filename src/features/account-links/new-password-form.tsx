'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState, useId } from 'react'

import { Button, Input } from '@/components/ui'
import { FieldError, FormAlert } from '@/features/auth/auth-form-parts'
import { setNewPassword } from './actions'
import { DeadLink } from './dead-link'
import type { NewPasswordFormState } from './types'

const initialState: NewPasswordFormState = { status: 'idle' }

export function NewPasswordForm({ token }: { token: string }) {
  const locale = useLocale()
  const t = useTranslations('AccountLinks')
  const auth = useTranslations('Auth')
  const [state, formAction, pending] = useActionState(setNewPassword, initialState)
  const id = useId()
  const invalid = state.status === 'invalid'

  // Used in another tab, or expired while the page was open.
  if (state.status === 'dead-link') return <DeadLink kind="reset-password" />

  return (
    <form action={formAction} className="space-y-5" data-testid="new-password-form">
      <input name="locale" type="hidden" value={locale} />
      <input name="token" type="hidden" value={token} />

      {state.status === 'failed' ? <FormAlert testId="new-password-error">{t('errorFailed')}</FormAlert> : null}

      <div>
        <label className="mb-2 block text-sm font-semibold text-foreground" htmlFor={id}>
          {t('newPasswordLabel')}
        </label>
        <Input
          aria-describedby={invalid ? `${id}-hint ${id}-error` : `${id}-hint`}
          aria-invalid={invalid ? true : undefined}
          autoComplete="new-password"
          id={id}
          name="password"
          required
          type="password"
        />
        <p className="mt-2 text-sm text-muted" id={`${id}-hint`}>
          {auth('passwordHint')}
        </p>
        {invalid ? <FieldError id={`${id}-error`} messageKey={state.error} /> : null}
      </div>

      <Button className="w-full" data-testid="new-password-submit" disabled={pending} type="submit">
        {pending ? t('resetSubmitting') : t('resetSubmit')}
      </Button>
    </form>
  )
}
