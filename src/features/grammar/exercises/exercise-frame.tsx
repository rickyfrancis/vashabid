'use client'

import { Lightbulb } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId, useState, type ReactNode } from 'react'

import { Button } from '@/components/ui'
import { ExerciseCredit } from '@/features/credits/text-credits'
import { cn } from '@/lib/cn'
import type { GrammarExerciseViewModel } from './view-model'

/** Feedback colours shared by the exercise types. */
export const verdictStyles = {
  right: 'border-success/50 bg-success/10',
  wrong: 'border-error/60 bg-error/10',
} as const

/**
 * What every exercise type shares: the instructions, the hint on request, the
 * check (or show the model) and try-again buttons, a live region that
 * announces the result, and the exercise's credit.
 */
export function ExerciseFrame({
  checked,
  children,
  exercise,
  feedback,
  notice,
  onCheck,
  onTryAgain,
}: {
  checked: boolean
  children: ReactNode
  exercise: GrammarExerciseViewModel
  /** Announced in the live region once checked. */
  feedback: ReactNode
  /** Announced before checking (a choice still to make). */
  notice?: ReactNode
  onCheck: () => void
  onTryAgain: () => void
}) {
  const t = useTranslations('ExercisePlayer')
  const [hintShown, setHintShown] = useState(false)
  const hintID = useId()
  const modelAnswer = exercise.grading === 'model-answer'

  return (
    <div className="space-y-5">
      {exercise.instructions ? (
        <div className="rounded-xl border border-border bg-surface-muted/60 px-4 py-3">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">{t('instructionsLabel')}</p>
          <p className="mt-1 text-sm leading-6 text-foreground">{exercise.instructions}</p>
        </div>
      ) : null}

      <div>{children}</div>

      {exercise.hint ? (
        <div>
          <Button
            aria-controls={hintID}
            aria-expanded={hintShown}
            onClick={() => setHintShown((shown) => !shown)}
            size="sm"
            type="button"
            variant="ghost"
          >
            <Lightbulb aria-hidden="true" size={16} />
            {hintShown ? t('hideHint') : t('showHint')}
          </Button>
          <div hidden={!hintShown} id={hintID}>
            {hintShown ? (
              <p className="mt-2 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm leading-6 text-foreground">
                <span className="font-semibold">{t('hintLabel')}: </span>
                {exercise.hint}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        {checked ? (
          <Button onClick={onTryAgain} type="button" variant="secondary">
            {t('tryAgain')}
          </Button>
        ) : (
          <Button onClick={onCheck} type="button">
            {modelAnswer ? t('showModel') : t('check')}
          </Button>
        )}
      </div>

      <div
        aria-live="polite"
        className={cn('text-base font-semibold leading-7', !checked && !notice && 'sr-only')}
        role="status"
      >
        {checked ? feedback : (notice ?? null)}
      </div>

      <ExerciseCredit answered={checked} credit={exercise.credit} />
    </div>
  )
}

/** The live region's summary for an exactly graded exercise. */
export function ExactFeedback({ items }: { items: readonly boolean[] }) {
  const t = useTranslations('ExercisePlayer')
  const right = items.filter(Boolean).length
  return right === items.length ? (
    <span className="text-success">{t('allRight')}</span>
  ) : (
    <span className="text-foreground">{t('someRight', { right, total: items.length })}</span>
  )
}
