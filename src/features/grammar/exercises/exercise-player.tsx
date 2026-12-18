'use client'

import { ChevronLeft, ChevronRight, History, PencilLine, RotateCcw } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

import { Button, Card } from '@/components/ui'
import { DragTextExercise } from './drag-text-exercise'
import { FillInExercise } from './fill-in-exercise'
import type { ExerciseResult } from './grading'
import { MarkWordsExercise } from './mark-words-exercise'
import { MultipleChoiceExercise } from './multiple-choice-exercise'
import type { LastExerciseResult } from '../grammar-path-view'
import type { GrammarExerciseSetViewModel, GrammarExerciseViewModel } from './view-model'

const lastResultMessages = {
  answered: 'lastAnswered',
  right: 'lastRight',
  wrong: 'lastWrong',
} as const satisfies Record<LastExerciseResult, string>

const players = {
  'drag-text': DragTextExercise,
  'fill-in': FillInExercise,
  'mark-words': MarkWordsExercise,
  'multiple-choice': MultipleChoiceExercise,
} satisfies Record<GrammarExerciseViewModel['exerciseType'], unknown>

/**
 * The exercise player of a grammar topic: its exercises one at a time, set
 * by set in order, and again from the start once the last is reached.
 * `onResult` hands each result on (the grammar path keeps a learner's); a
 * retry is a new result. With `lastResults` each exercise says how the
 * learner did last time.
 */
export function ExercisePlayer({
  lastResults = {},
  notice,
  onResult,
  sets,
}: {
  /** Each answered exercise's latest result, by exercise id. */
  lastResults?: Readonly<Record<number, LastExerciseResult>>
  /** Shown under the description (a visitor's results are not kept). */
  notice?: ReactNode
  onResult?: (result: ExerciseResult) => void
  sets: readonly GrammarExerciseSetViewModel[]
}) {
  const t = useTranslations('ExercisePlayer')
  const tPath = useTranslations('GrammarPath')
  const exercises = sets.flatMap((set, setIndex) =>
    set.exercises.map((exercise, exerciseIndex) => ({ exercise, exerciseIndex, setIndex })),
  )
  const [position, setPosition] = useState(0)
  const headingID = useId()
  const progressRef = useRef<HTMLParagraphElement>(null)
  const moved = useRef(false)
  // Once the learner moves, focus goes to the new exercise, so a screen reader starts there.
  useEffect(() => {
    if (moved.current) progressRef.current?.focus()
  }, [position])
  const current = exercises[position]
  if (!current) return null

  const go = (next: number) => {
    moved.current = true
    setPosition(next)
  }
  const Player = players[current.exercise.exerciseType]
  const last = position === exercises.length - 1

  return (
    // The topic links of mistake cards and exam items come here (#147); one player is on a page.
    <section aria-labelledby={headingID} className="scroll-mt-24" id="exercises">
    <Card className="p-5 sm:p-7">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">{t('eyebrow')}</p>
      <h2 className="mt-1 flex items-center gap-2 font-display text-2xl font-semibold text-foreground" id={headingID}>
        <PencilLine aria-hidden="true" size={22} />
        {t('title')}
      </h2>
      <p className="mt-2 text-sm leading-6 text-muted">{t('description')}</p>
      {notice ? <p className="mt-2 text-sm leading-6 text-foreground">{notice}</p> : null}

      <p
        className="mt-6 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        ref={progressRef}
        tabIndex={-1}
      >
        {t('progress', {
          exercise: current.exerciseIndex + 1,
          exercises: sets[current.setIndex].exercises.length,
          set: current.setIndex + 1,
          sets: sets.length,
        })}
      </p>
      {lastResults[current.exercise.id] ? (
        <p className="mt-1 flex items-center gap-1.5 text-xs text-muted" data-testid="exercise-last-result">
          <History aria-hidden="true" size={13} />
          {tPath(lastResultMessages[lastResults[current.exercise.id]])}
        </p>
      ) : null}

      <div className="mt-4">
        <Player exercise={current.exercise} key={current.exercise.id} onResult={onResult} />
      </div>

      <nav aria-label={t('title')} className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <Button disabled={position === 0} onClick={() => go(position - 1)} type="button" variant="ghost">
          <ChevronLeft aria-hidden="true" size={18} />
          {t('previous')}
        </Button>
        {last ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted">{t('finished')}</p>
            {exercises.length > 1 ? (
              <Button onClick={() => go(0)} size="sm" type="button" variant="ghost">
                <RotateCcw aria-hidden="true" size={16} />
                {tPath('startAgain')}
              </Button>
            ) : null}
          </div>
        ) : null}
        <Button disabled={last} onClick={() => go(position + 1)} type="button" variant="secondary">
          {t('next')}
          <ChevronRight aria-hidden="true" size={18} />
        </Button>
      </nav>
    </Card>
    </section>
  )
}
