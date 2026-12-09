'use client'

import { ChevronLeft, ChevronRight, PencilLine } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useId, useRef, useState } from 'react'

import { Button, Card } from '@/components/ui'
import { DragTextExercise } from './drag-text-exercise'
import { FillInExercise } from './fill-in-exercise'
import type { ExerciseResult } from './grading'
import { MarkWordsExercise } from './mark-words-exercise'
import { MultipleChoiceExercise } from './multiple-choice-exercise'
import type { GrammarExerciseSetViewModel, GrammarExerciseViewModel } from './view-model'

const players = {
  'drag-text': DragTextExercise,
  'fill-in': FillInExercise,
  'mark-words': MarkWordsExercise,
  'multiple-choice': MultipleChoiceExercise,
} satisfies Record<GrammarExerciseViewModel['exerciseType'], unknown>

/**
 * The exercise player of a grammar topic: its exercises one at a time, set
 * by set in order. Results are not kept yet; `onResult` hands each one on
 * (the grammar path, #39, keeps them per learner).
 */
export function ExercisePlayer({
  onResult,
  sets,
}: {
  onResult?: (result: ExerciseResult) => void
  sets: readonly GrammarExerciseSetViewModel[]
}) {
  const t = useTranslations('ExercisePlayer')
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
    <section aria-labelledby={headingID}>
    <Card className="p-5 sm:p-7">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">{t('eyebrow')}</p>
      <h2 className="mt-1 flex items-center gap-2 font-display text-2xl font-semibold text-foreground" id={headingID}>
        <PencilLine aria-hidden="true" size={22} />
        {t('title')}
      </h2>
      <p className="mt-2 text-sm leading-6 text-muted">{t('description')}</p>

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

      <div className="mt-4">
        <Player exercise={current.exercise} key={current.exercise.id} onResult={onResult} />
      </div>

      <nav aria-label={t('title')} className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <Button disabled={position === 0} onClick={() => go(position - 1)} type="button" variant="ghost">
          <ChevronLeft aria-hidden="true" size={18} />
          {t('previous')}
        </Button>
        {last ? <p className="text-sm text-muted">{t('finished')}</p> : null}
        <Button disabled={last} onClick={() => go(position + 1)} type="button" variant="secondary">
          {t('next')}
          <ChevronRight aria-hidden="true" size={18} />
        </Button>
      </nav>
    </Card>
    </section>
  )
}
