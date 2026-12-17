'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState, useId } from 'react'

import { Button, Input } from '@/components/ui'
import { FormAlert } from '@/features/auth/auth-form-parts'
import { deleteAccount } from './actions'
import type { DeleteAccountFormState, DeleteAccountRefusal } from './types'

const initialState: DeleteAccountFormState = { status: 'idle' }

const messages = {
  failed: 'errorFailed',
  'last-admin': 'errorLastAdmin',
  locked: 'errorLocked',
  unconfirmed: 'errorUnconfirmed',
  'wrong-password': 'errorWrongPassword',
} as const satisfies Record<Exclude<DeleteAccountRefusal, 'rate-limited'>, string>

/**
 * Says what goes and that it is for good, then asks for the password and a
 * tick. The button is described by both lists, so a screen reader says them
 * to somebody who jumps straight to it.
 */
export function DeleteAccountForm() {
  const locale = useLocale()
  const t = useTranslations('Account')
  const signIn = useTranslations('Auth')
  const [state, formAction, pending] = useActionState(deleteAccount, initialState)
  const id = useId()
  const ids = {
    consequences: `${id}-consequences`,
    error: `${id}-error`,
    heading: `${id}-heading`,
    password: `${id}-password`,
  }
  const wrongPassword = state.status === 'wrong-password'

  return (
    <form action={formAction} aria-labelledby={ids.heading} className="space-y-5" data-testid="delete-account-form">
      <h3 className="text-lg font-semibold text-foreground" id={ids.heading}>
        {t('deleteTitle')}
      </h3>
      <input name="locale" type="hidden" value={locale} />

      <div className="space-y-3 text-sm leading-6 text-foreground" id={ids.consequences}>
        <p>{t('deleteIntro')}</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>{t('deletesAccount')}</li>
          <li>{t('deletesWords')}</li>
          <li>{t('deletesGrammar')}</li>
          <li>{t('deletesExam')}</li>
        </ul>
        <p className="font-semibold">{t('deleteFinality')}</p>
        <p className="text-muted">{t('reportsStay')}</p>
      </div>

      {state.status === 'idle' ? null : (
        <div id={ids.error}>
          <FormAlert testId="delete-account-error">
            {state.status === 'rate-limited' ? signIn('errorRateLimited') : t(messages[state.status])}
          </FormAlert>
        </div>
      )}

      <div>
        <label className="mb-2 block text-sm font-semibold text-foreground" htmlFor={ids.password}>
          {t('passwordLabel')}
        </label>
        <Input
          aria-describedby={wrongPassword ? ids.error : undefined}
          aria-invalid={wrongPassword ? true : undefined}
          autoComplete="current-password"
          className="max-w-sm"
          id={ids.password}
          name="password"
          required
          type="password"
        />
      </div>

      <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-foreground">
        <input className="mt-1 size-4 shrink-0 accent-brand-700" name="confirm" required type="checkbox" />
        {t('confirmLabel')}
      </label>

      <Button aria-describedby={ids.consequences} disabled={pending} type="submit" variant="danger">
        {pending ? t('deleting') : t('delete')}
      </Button>
    </form>
  )
}
