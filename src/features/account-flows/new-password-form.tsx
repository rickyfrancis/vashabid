'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState, useId } from 'react'

import { Field, Notice } from '@/components/ds'
import { acceptInvitation, setNewPassword } from '@/features/account-links/actions'
import type { LinkKind } from '@/features/account-links/kinds'
import type { NewPasswordFormState } from '@/features/account-links/types'
import { DeadLinkNotice } from './dead-link-notice'
import { ErrorSummary, FlowSubmit } from './flow-parts'

const initialState: NewPasswordFormState = { status: 'idle' }

/** Sets the password of an account: a new one with a reset link, the first one with an invitation. */
export function NewPasswordFlowForm({ address, kind, signedInAs, token }: {
  /** The masked address of the account the link is for: the link signs into it. */
  address?: string
  kind: Exclude<LinkKind, 'confirm-address'>
  /** The name of whoever is signed in in this browser; their session ends. */
  signedInAs?: string
  token: string
}) {
  const locale = useLocale()
  const t = useTranslations('AccountLinks')
  const auth = useTranslations('Auth')
  const d = useTranslations('Design')
  const [state, formAction] = useActionState(kind === 'invitation' ? acceptInvitation : setNewPassword, initialState)
  const id = useId()
  const error = state.status === 'invalid' ? auth(state.error) : undefined

  // Used in another tab, or expired while the page was open.
  if (state.status === 'dead-link') return <DeadLinkNotice arrived kind={kind} />

  return (
    <form action={formAction} className="flow-form" data-testid="new-password-form" noValidate>
      <input name="locale" type="hidden" value={locale} />
      <input name="token" type="hidden" value={token} />
      {address ? <p className="flow-aside" data-testid="link-for">{t('linkFor', { address })}</p> : null}
      <ErrorSummary answer={state} items={error ? [{ id, message: error }] : []} />
      {state.status === 'failed' ? <div data-testid="new-password-error"><Notice tone="warning">{t('errorFailed')}</Notice></div> : null}

      <Field
        autoComplete="new-password"
        error={error}
        hint={auth('passwordHint')}
        id={id}
        kind="password"
        label={kind === 'invitation' ? auth('passwordLabel') : t('newPasswordLabel')}
        name="password"
        required
        showLabel={d('showPassword')}
      />
      {signedInAs ? <p className="flow-aside" data-testid="signed-in-here">{t('signedInHere', { name: signedInAs })}</p> : null}
      <FlowSubmit label={t(kind === 'invitation' ? 'inviteSubmit' : 'resetSubmit')} pendingLabel={t('resetSubmitting')} testId="new-password-submit" />
    </form>
  )
}
