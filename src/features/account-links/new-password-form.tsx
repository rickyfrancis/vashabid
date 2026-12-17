'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState, useId } from 'react'

import { Button, Input } from '@/components/ui'
import { FieldError, FormAlert } from '@/features/auth/auth-form-parts'
import { acceptInvitation, setNewPassword } from './actions'
import { DeadLink } from './dead-link'
import type { LinkKind } from './kinds'
import type { NewPasswordFormState } from './types'

const initialState: NewPasswordFormState = { status: 'idle' }

/** Sets the password of an account: a new one with a reset link, the first one with an invitation. */
export function NewPasswordForm({ kind, token }: { kind: Exclude<LinkKind, 'confirm-address'>; token: string }) {
  const locale = useLocale()
  const t = useTranslations('AccountLinks')
  const auth = useTranslations('Auth')
  const [state, formAction, pending] = useActionState(kind === 'invitation' ? acceptInvitation : setNewPassword, initialState)
  const id = useId()
  const invalid = state.status === 'invalid'

  // Used in another tab, or expired while the page was open.
  if (state.status === 'dead-link') return <DeadLink kind={kind} />

  return (
    <form action={formAction} className="space-y-5" data-testid="new-password-form">
      <input name="locale" type="hidden" value={locale} />
      <input name="token" type="hidden" value={token} />

      {state.status === 'failed' ? <FormAlert testId="new-password-error">{t('errorFailed')}</FormAlert> : null}

      <div>
        <label className="mb-2 block text-sm font-semibold text-foreground" htmlFor={id}>
          {kind === 'invitation' ? auth('passwordLabel') : t('newPasswordLabel')}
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
        {pending ? t('resetSubmitting') : t(kind === 'invitation' ? 'inviteSubmit' : 'resetSubmit')}
      </Button>
    </form>
  )
}
