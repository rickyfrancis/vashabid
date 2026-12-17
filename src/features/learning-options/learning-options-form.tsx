'use client'

import { CircleCheck } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useActionState, useId } from 'react'
import { useFormStatus } from 'react-dom'

import { Button, Input } from '@/components/ui'
import { FormAlert } from '@/features/auth/auth-form-parts'
import { SignupLink, useSignupOpen } from '@/features/auth/signup-link'
import { GenderImagesOption } from '@/features/memory-hooks/gender-images-option'
import { saveLearningOptions } from './actions'
import { LearningOptionsFields } from './learning-options-fields'
import { MAX_DAILY_NEW_WORD_LIMIT, type LearningSetup } from './options'
import type { ReviewCardOptions } from './review-card-options'
import { ReviewCardOptionsFields } from './review-card-options-fields'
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
  dailyNewWordLimit,
  genderImages,
  reviewCards,
  setup,
  signedIn,
}: {
  batches: readonly number[]
  /** A learner's limit; a visitor has none (no review without an account). */
  dailyNewWordLimit?: number
  /** Whether a learner's nouns show their gender image (#86); a visitor has no switch. */
  genderImages?: boolean
  /** A learner's review card options (#88); a visitor has none. */
  reviewCards?: ReviewCardOptions
  setup: LearningSetup
  signedIn: boolean
}) {
  const t = useTranslations('LearningOptions')
  const limitId = useId()
  const signupOpen = useSignupOpen()
  const [state, formAction] = useActionState(saveLearningOptions, initialState)

  return (
    <form action={formAction} className="space-y-8" data-testid="learning-options-form">
      {signedIn ? null : (
        <p
          className="rounded-xl border border-border bg-surface-muted p-4 text-sm leading-6 text-foreground"
          data-testid="learning-options-visitor-note"
        >
          {t(signupOpen ? 'visitorNote' : 'visitorNoteClosed')}{' '}
          <SignupLink className="font-semibold underline underline-offset-4">{t('signup')}</SignupLink>
        </p>
      )}

      <LearningOptionsFields
        batchKind={signedIn ? 'starting' : 'current'}
        batches={batches}
        defaults={setup}
      />

      {dailyNewWordLimit === undefined ? null : (
        <div>
          <label className="mb-1 block text-sm font-semibold text-foreground" htmlFor={limitId}>
            {t('dailyNewWordLimitLabel')}
          </label>
          <p className="mb-2 text-sm text-muted" id={`${limitId}-description`}>
            {t('dailyNewWordLimitDescription')}
          </p>
          <Input
            aria-describedby={`${limitId}-description`}
            className="max-w-32"
            data-testid="learning-options-daily-limit"
            defaultValue={dailyNewWordLimit}
            id={limitId}
            inputMode="numeric"
            max={MAX_DAILY_NEW_WORD_LIMIT}
            min={1}
            name="dailyNewWordLimit"
            required
            step={1}
            type="number"
          />
        </div>
      )}

      {reviewCards === undefined ? null : <ReviewCardOptionsFields defaults={reviewCards} />}

      {genderImages === undefined ? null : <GenderImagesOption defaultChecked={genderImages} />}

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
