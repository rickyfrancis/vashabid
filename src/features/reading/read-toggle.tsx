'use client'

import { Check, Circle } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { useFormStatus } from 'react-dom'

import { buttonStyles } from '@/components/ui'
import { FormAlert } from '@/features/auth/auth-form-parts'
import { Link } from '@/features/i18n/navigation'
import type { ReadMarkFormState } from './read-mark-form-state'
import { setSentenceRead } from './read-marks-actions'

function ToggleButton({ describedBy, read }: { describedBy: string; read: boolean }) {
  const t = useTranslations('Reading')
  const { pending } = useFormStatus()

  return (
    <button
      aria-describedby={describedBy}
      aria-pressed={read}
      className={buttonStyles({ size: 'sm', variant: read ? 'primary' : 'secondary' })}
      data-testid="reading-read-toggle"
      // One save at a time: a second click waits for the first (the unique index catches the rest).
      disabled={pending}
      name="read"
      type="submit"
      value={String(!read)}
    >
      {read ? <Check aria-hidden="true" size={16} /> : <Circle aria-hidden="true" size={16} />}
      {t('readToggle')}
    </button>
  )
}

/**
 * A reading sentence's read mark (#38): a toggle button (`aria-pressed`)
 * described by its sentence. The new state shows once the server has kept
 * it; a failed save says so and keeps the old one, and a learner whose
 * session ended is asked to sign in.
 */
export function ReadToggle({ describedBy, read, sentenceId }: { describedBy: string; read: boolean; sentenceId: number }) {
  const t = useTranslations('Reading')
  const [state, formAction] = useActionState(setSentenceRead, { status: 'idle' } as ReadMarkFormState)
  const shown = state.status === 'read' ? true : state.status === 'unread' ? false : read

  return (
    <div className="flex flex-col gap-3">
      <form action={formAction}>
        <input name="sentence" type="hidden" value={sentenceId} />
        <ToggleButton describedBy={describedBy} read={shown} />
      </form>
      {state.status === 'error' ? <FormAlert testId="reading-read-error">{t('readSaveFailed')}</FormAlert> : null}
      {state.status === 'visitor' ? (
        <div className="space-y-2">
          <FormAlert testId="reading-read-signed-out">{t('readSignedOut')}</FormAlert>
          <Link className="text-sm font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200" href="/login">
            {t('signIn')}
          </Link>
        </div>
      ) : null}
    </div>
  )
}
