'use client'

import { CircleCheck } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { useFormStatus } from 'react-dom'

import { Button } from '@/components/ui'
import { FormAlert } from '@/features/auth/auth-form-parts'
import { Link } from '@/features/i18n/navigation'
import { saveLearningOptions } from './actions'
import { LearningOptionsFields } from './learning-options-fields'
import type { LearningSetup } from './options'
import type { LearningOptionsFormState } from './types'

const initialState: LearningOptionsFormState = { status: 'idle' }

function SaveButton() {
  const t = useTranslations('LearningOptions')
  const { pending } = useFormStatus()

  return (
    <Button data-testid="learning-options-save" disabled={pending} type="submit">
      {pending ? t('saving') : t('save')}
    </Button>
  )
}

/**
 * The settings page's form. A learner's save goes to their profile and the
 * cookie; a visitor's to the cookie only, which carries over when they sign up.
 */
export function LearningOptionsForm({
  batches,
  setup,
  signedIn,
}: {
  batches: readonly number[]
  setup: LearningSetup
  signedIn: boolean
}) {
  const t = useTranslations('LearningOptions')
  const [state, formAction] = useActionState(saveLearningOptions, initialState)

  return (
    <form action={formAction} className="space-y-8" data-testid="learning-options-form">
      {signedIn ? null : (
        <p
          className="rounded-xl border border-border bg-surface-muted p-4 text-sm leading-6 text-foreground"
          data-testid="learning-options-visitor-note"
        >
          {t('visitorNote')}{' '}
          <Link className="font-semibold underline underline-offset-4" href="/signup">
            {t('signup')}
          </Link>
        </p>
      )}

      <LearningOptionsFields
        batchKind={signedIn ? 'starting' : 'current'}
        batches={batches}
        defaults={setup}
      />

      {state.status === 'invalid' ? (
        <FormAlert testId="learning-options-error">{t('invalid')}</FormAlert>
      ) : null}

      <div className="flex flex-wrap items-center gap-4">
        <SaveButton />
        {state.status === 'saved' ? (
          <p
            className="inline-flex items-center gap-2 text-sm font-semibold text-success"
            data-testid="learning-options-saved"
            role="status"
          >
            <CircleCheck aria-hidden="true" size={17} />
            {t('saved')}
          </p>
        ) : null}
      </div>
    </form>
  )
}
