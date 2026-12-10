'use client'

import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'

import { cn } from '@/lib/cn'
import { ExerciseFrame, verdictStyles } from './exercise-frame'
import { gradeExercise, type ExerciseResult } from './grading'
import { promptParts } from './model'
import type { GrammarExerciseViewModel } from './view-model'

/** The prompt with each blank shown as a gap to fill by choosing. */
export function PromptWithGaps({ prompt }: { prompt: string }) {
  return (
    <p className="text-lg leading-8 text-foreground" lang="de">
      {promptParts(prompt).map((part, position) =>
        part.kind === 'text' ? (
          <span key={position}>{part.text}</span>
        ) : (
          <span aria-label="…" className="mx-1 inline-block w-16 border-b-2 border-border-strong align-baseline" key={position} role="img" />
        ),
      )}
    </p>
  )
}

/** Multiple choice: one choice among the options; any right option Wörter lists counts. */
export function MultipleChoiceExercise({
  exercise,
  onResult,
}: {
  exercise: GrammarExerciseViewModel
  onResult?: (result: ExerciseResult) => void
}) {
  const t = useTranslations('ExercisePlayer')
  const name = useId()
  const [choice, setChoice] = useState<null | string>(null)
  const [verdict, setVerdict] = useState<boolean | null>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const answer = exercise.answers[0]
  const checked = verdict !== null

  const check = () => {
    if (choice === null) {
      setNotice(t('chooseFirst'))
      return
    }
    const result = gradeExercise(exercise, { choice })
    if (!result) return
    setVerdict(result.grading === 'exact' && result.correct)
    onResult?.(result)
  }

  return (
    <ExerciseFrame
      checked={checked}
      exercise={exercise}
      feedback={
        verdict ? (
          <span className="text-success">{t('rightChoice', { answer: choice ?? '' })}</span>
        ) : (
          <span>{t('wrongChoice', { answer: answer.accepted[0] })}</span>
        )
      }
      notice={notice}
      onCheck={check}
      onTryAgain={() => setVerdict(null)}
    >
      <PromptWithGaps prompt={exercise.prompt} />
      <div aria-label={t('choicesLegend')} className="mt-4 grid gap-2 sm:grid-cols-2" role="radiogroup">
          {exercise.options.map((option) => {
            const selected = choice === option
            return (
              <label
                className={cn(
                  'flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface px-4 py-2 text-base has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus',
                  selected && 'border-brand-500',
                  checked && selected && (verdict ? verdictStyles.right : verdictStyles.wrong),
                  checked && 'cursor-default',
                )}
                key={option}
              >
                <input
                  checked={selected}
                  className="size-4 accent-brand-700"
                  disabled={checked}
                  name={name}
                  onChange={() => {
                    setChoice(option)
                    setNotice(null)
                  }}
                  type="radio"
                  value={option}
                />
                <span lang="de">{option}</span>
              </label>
            )
          })}
      </div>
    </ExerciseFrame>
  )
}
