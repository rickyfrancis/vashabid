'use client'

import { BookmarkPlus, CircleCheck, UserPlus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'

import { buttonStyles } from '@/components/ui'
import { FormAlert } from '@/features/auth/auth-form-parts'
import { SessionEndBoundary } from '@/features/auth/session-end-boundary'
import { SignupLink, useSignupOpen } from '@/features/auth/signup-link'
import { addToVocabulary } from './vocabulary-actions'
import type { VocabularyFormState } from './vocabulary-form-state'
import type { VocabularyStatus } from './vocabulary-service'

function SubmitButton({
  children,
  known,
  testId,
  variant,
}: {
  children: React.ReactNode
  known: boolean
  testId: string
  variant: 'primary' | 'secondary'
}) {
  const { pending } = useFormStatus()

  return (
    <button
      className={buttonStyles({ variant })}
      data-testid={testId}
      disabled={pending}
      name="known"
      type="submit"
      value={String(known)}
    >
      {children}
    </button>
  )
}

/**
 * A word page's "Add to my vocabulary" and "I know this word" for a signed-in
 * learner; a visitor is asked to sign up. Nothing on the page is locked. A
 * session that has ended is said here, and the rest of the page stays.
 */
export function VocabularyControls({ slug, status }: { slug: string; status: VocabularyStatus }) {
  return (
    <SessionEndBoundary part>
      <Controls slug={slug} status={status} />
    </SessionEndBoundary>
  )
}

function Controls({ slug, status }: { slug: string; status: VocabularyStatus }) {
  const t = useTranslations('Vocabulary')
  const signupOpen = useSignupOpen()
  const [state, formAction] = useActionState(addToVocabulary, { status } as VocabularyFormState)
  // The newer of the two says where the word stands: the last save, or the page brought up to date in place (#190).
  const [shown, setShown] = useState<VocabularyStatus>(state.status === 'error' ? status : state.status)
  const [seen, setSeen] = useState({ state, status })
  if (seen.state !== state || seen.status !== status) {
    setSeen({ state, status })
    if (seen.status !== status) setShown(status)
    else if (state.status !== 'error') setShown(state.status)
  }

  if (shown === 'visitor') {
    return (
      <p className="text-sm leading-6 text-muted" data-testid="vocabulary-signup-prompt">
        <UserPlus aria-hidden="true" className="mr-2 inline" size={16} />
        {t(signupOpen ? 'visitorPrompt' : 'visitorPromptClosed')}{' '}
        <SignupLink className="font-semibold text-foreground underline underline-offset-4">{t('signup')}</SignupLink>
      </p>
    )
  }

  return (
    <form action={formAction} className="space-y-3" data-testid="vocabulary-controls">
      <input name="slug" readOnly type="hidden" value={slug} />
      {shown === 'learning' || shown === 'known' ? (
        <p
          className="inline-flex items-center gap-2 text-sm font-semibold text-success"
          data-testid="vocabulary-status"
          role="status"
        >
          <CircleCheck aria-hidden="true" size={17} />
          {t(shown === 'known' ? 'known' : 'learning')}
        </p>
      ) : null}
      {shown === 'known' ? null : (
        <div className="flex flex-wrap gap-3">
          {shown === 'not-in-vocabulary' ? (
            <SubmitButton known={false} testId="vocabulary-add" variant="primary">
              <BookmarkPlus aria-hidden="true" size={17} />
              {t('add')}
            </SubmitButton>
          ) : null}
          <SubmitButton known testId="vocabulary-known" variant="secondary">
            {t('markKnown')}
          </SubmitButton>
        </div>
      )}
      {state.status === 'error' ? <FormAlert testId="vocabulary-error">{t('error')}</FormAlert> : null}
    </form>
  )
}
