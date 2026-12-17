'use client'

import { Milestone } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useActionState, useId } from 'react'
import { useFormStatus } from 'react-dom'

import { buttonStyles, Card } from '@/components/ui'
import { FormAlert } from '@/features/auth/auth-form-parts'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import type { GrammarDoneFormState } from '@/features/learning/grammar-done-form-state'
import { setGrammarTopicDone } from '@/features/learning/grammar-path-actions'
import { GrammarMark } from './grammar-mark'
import type { GrammarPathTopicViewModel } from './grammar-path-view'

const explanations = {
  done: 'doneExplained',
  'not-yet': 'notYetExplained',
  ready: 'readyExplained',
} as const

function DoneButton({ done, label }: { done: boolean; label: string }) {
  const { pending } = useFormStatus()

  return (
    <button
      className={buttonStyles({ size: 'sm', variant: done ? 'primary' : 'secondary' })}
      data-testid="grammar-done-toggle"
      disabled={pending}
      name="done"
      type="submit"
      value={String(done)}
    >
      {label}
    </button>
  )
}

/**
 * How the learner (or visitor) stands on a topic with the grammar path on:
 * its mark and why, the learner's progress through its exercises, and the
 * mark done / not done toggle. A topic done by its exercises needs no toggle;
 * a visitor has neither progress nor toggle.
 */
export function GrammarPathStatus({ path, slug }: { path: GrammarPathTopicViewModel; slug: string }) {
  const t = useTranslations('GrammarPath')
  const headingID = useId()
  const [state, formAction] = useActionState(setGrammarTopicDone, { status: 'idle' } as GrammarDoneFormState)
  const markedDone = state.status === 'done' ? true : state.status === 'not-done' ? false : path.markedDone
  const mark = path.doneByExercises || markedDone ? 'done' : path.ready ? 'ready' : 'not-yet'
  const learner = path.progress !== null

  return (
    <section aria-labelledby={headingID} data-testid="grammar-path-status">
      <Card className="p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-foreground" id={headingID}>
          <Milestone aria-hidden="true" size={20} />
          {t('statusTitle')}
        </h2>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <GrammarMark mark={mark} />
          {path.progress ? (
            <span className="text-sm text-muted" data-testid="grammar-progress">
              {t('progress', {
                answered: path.progress.answered,
                exercises: path.progress.exercises,
                graded: path.progress.exactGraded,
                right: path.progress.exactRight,
              })}
            </span>
          ) : null}
        </div>
        <p className="mt-3 text-sm leading-6 text-foreground">
          {mark === 'done'
            ? path.doneByExercises
              ? t('doneByExercises')
              : t('markedDoneNote')
            : t(explanations[mark])}
        </p>
        <p className="mt-1 text-sm leading-6 text-muted">{t('sortedNote')}</p>

        {learner && !path.doneByExercises ? (
          <form action={formAction} className="mt-4">
            <input name="slug" type="hidden" value={slug} />
            <DoneButton done={!markedDone} label={markedDone ? t('markNotDoneButton') : t('markDoneButton')} />
          </form>
        ) : null}
        {state.status === 'error' ? (
          <div className="mt-3">
            <FormAlert testId="grammar-done-error">{t('saveFailed')}</FormAlert>
          </div>
        ) : null}
        {state.status === 'visitor' ? (
          <div className="mt-3 space-y-3" data-testid="grammar-done-signed-out">
            <FormAlert testId="grammar-done-signed-out-alert">{t('doneSignedOut')}</FormAlert>
            <SignInInNewTab />
          </div>
        ) : null}
      </Card>
    </section>
  )
}
