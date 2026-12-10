'use client'

import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'

import { cn } from '@/lib/cn'
import { ExactFeedback, ExerciseFrame, verdictStyles } from './exercise-frame'
import { gradeExercise, MAX_ANSWER_LENGTH, type ExerciseResult } from './grading'
import { promptParts } from './model'
import type { GrammarExerciseViewModel } from './view-model'

function WordBank({ words }: { words: readonly string[] }) {
  const t = useTranslations('ExercisePlayer')
  if (words.length === 0) return null
  return (
    <ul aria-label={t('wordBank')} className="mb-4 flex flex-wrap gap-2" lang="de">
      {words.map((word, index) => (
        <li className="rounded-lg border border-border bg-surface px-2.5 py-1 text-sm" key={`${word}-${index}`}>
          {word}
        </li>
      ))}
    </ul>
  )
}

/**
 * Fill in: one input per blank. Exact grading marks each blank right or not
 * and shows the answer of each wrong one; a model-answer exercise shows the
 * model to compare instead, without a grade. The answers stay as checked
 * until try again.
 */
export function FillInExercise({
  exercise,
  onResult,
}: {
  exercise: GrammarExerciseViewModel
  onResult?: (result: ExerciseResult) => void
}) {
  const t = useTranslations('ExercisePlayer')
  const countIdPrefix = useId()
  const [values, setValues] = useState<string[]>(() => exercise.answers.map(() => ''))
  const [items, setItems] = useState<boolean[] | null>(null)
  const modelAnswer = exercise.grading === 'model-answer'
  const checked = items !== null
  const longest = Math.max(...exercise.answers.flatMap((answer) => answer.accepted.map((entry) => entry.length)), 4)

  const check = () => {
    const result = gradeExercise(exercise, { blanks: values })
    if (!result) return
    setItems(result.grading === 'exact' ? result.items : [])
    onResult?.(result)
  }

  return (
    <ExerciseFrame
      checked={checked}
      exercise={exercise}
      feedback={modelAnswer ? t('compareWithModel') : <ExactFeedback items={items ?? []} />}
      onCheck={check}
      onTryAgain={() => setItems(null)}
    >
      <WordBank words={exercise.options} />
      <p className="text-lg leading-[2.6rem] text-foreground" lang="de">
        {promptParts(exercise.prompt).map((part, position) => {
          if (part.kind === 'text') return <span key={position}>{part.text}</span>
          const graded = checked && !modelAnswer ? items[part.index] : undefined
          const countId = `${countIdPrefix}-${part.index}`
          return (
            <span className="inline-flex flex-wrap items-baseline gap-x-2" key={position}>
              <input
                aria-describedby={modelAnswer ? countId : undefined}
                aria-invalid={graded === undefined ? undefined : !graded}
                aria-label={t('blankLabel', { number: part.index + 1 })}
                autoCapitalize="off"
                autoComplete="off"
                className={cn(
                  'mx-1 rounded-lg border border-border-strong bg-surface px-2 py-1 text-base leading-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus',
                  modelAnswer ? 'w-full min-w-[16rem] sm:w-[28rem]' : 'max-w-full',
                  graded === true && verdictStyles.right,
                  graded === false && verdictStyles.wrong,
                )}
                lang="de"
                maxLength={MAX_ANSWER_LENGTH}
                // Frozen once checked, so the verdict is always for what is written; try again unfreezes.
                readOnly={checked}
                onChange={(event) => {
                  const value = event.target.value
                  setValues((current) => current.map((entry, index) => (index === part.index ? value : entry)))
                }}
                spellCheck={false}
                style={modelAnswer ? undefined : { width: `${longest + 3}ch` }}
                type="text"
                value={values[part.index] ?? ''}
              />
              {modelAnswer ? (
                <span className="text-xs text-muted" id={countId}>
                  {t('answerLength', { count: (values[part.index] ?? '').length, max: MAX_ANSWER_LENGTH })}
                </span>
              ) : null}
              {graded === false ? (
                <span className="text-sm font-semibold text-error">
                  {t('answerIs', { answer: exercise.answers[part.index].accepted[0] })}
                </span>
              ) : null}
            </span>
          )
        })}
      </p>
      {checked && modelAnswer ? (
        <div className="mt-4 rounded-xl border border-brand-200 bg-brand-50/60 px-4 py-3 dark:border-brand-800 dark:bg-brand-950/30">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">{t('modelAnswerTitle')}</p>
          <ol className={cn('mt-2 space-y-1 text-base leading-7', exercise.answers.length > 1 && 'list-decimal pl-5')} lang="de">
            {exercise.answers.map((answer, index) => (
              <li key={index}>{answer.accepted[0]}</li>
            ))}
          </ol>
        </div>
      ) : null}
    </ExerciseFrame>
  )
}
