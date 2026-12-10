'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { cn } from '@/lib/cn'
import { ExerciseFrame, verdictStyles } from './exercise-frame'
import { gradeExercise, gradeMarkedWords, type ExerciseResult, type MarkedWordVerdict } from './grading'
import { promptTokens } from './model'
import type { GrammarExerciseViewModel } from './view-model'

const verdictLabels: Record<MarkedWordVerdict, 'markedRight' | 'markedWrong' | 'missedWord'> = {
  missed: 'missedWord',
  right: 'markedRight',
  wrong: 'markedWrong',
}

/**
 * Mark words: each word of the prompt toggles. Right when exactly the words
 * to mark are marked, each in its place: the same word elsewhere does not
 * count.
 */
export function MarkWordsExercise({
  exercise,
  onResult,
}: {
  exercise: GrammarExerciseViewModel
  onResult?: (result: ExerciseResult) => void
}) {
  const t = useTranslations('ExercisePlayer')
  const [marked, setMarked] = useState<ReadonlySet<number>>(() => new Set())
  const [graded, setGraded] = useState<ReturnType<typeof gradeMarkedWords> | null>(null)
  const checked = graded !== null

  const toggle = (index: number) =>
    setMarked((current) => {
      const next = new Set(current)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })

  const check = () => {
    setGraded(gradeMarkedWords(exercise.prompt, exercise.answers, marked))
    const result = gradeExercise(exercise, { marked: [...marked].sort((a, b) => a - b) })
    if (result) onResult?.(result)
  }

  const wrongMarks = graded ? [...graded.verdicts.values()].filter((verdict) => verdict === 'wrong').length : 0
  const found = graded ? graded.items.filter(Boolean).length : 0

  return (
    <ExerciseFrame
      checked={checked}
      exercise={exercise}
      feedback={
        graded?.correct ? (
          <span className="text-success">{t('allRight')}</span>
        ) : (
          <span>
            {t('markSummary', { right: found, total: graded?.items.length ?? 0 })}
            {wrongMarks > 0 ? `. ${t('wrongMarks', { count: wrongMarks })}.` : null}
          </span>
        )
      }
      onCheck={check}
      onTryAgain={() => setGraded(null)}
    >
      <p className="mb-2 text-sm leading-6 text-muted">{t('markHelp')}</p>
      <p className="text-lg leading-[2.4rem] text-foreground" lang="de">
        {promptTokens(exercise.prompt).map((token, position) => {
          if (token.kind === 'gap') return <span key={position}>{token.text}</span>
          const isMarked = marked.has(token.index)
          const verdict = graded?.verdicts.get(token.index)
          return (
            <button
              aria-label={verdict ? `${token.text}, ${t(verdictLabels[verdict])}` : undefined}
              aria-pressed={isMarked}
              className={cn(
                'rounded-md border border-transparent px-0.5 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-default',
                isMarked && 'border-brand-500 bg-brand-100 font-semibold dark:bg-brand-900',
                verdict === 'right' && verdictStyles.right,
                verdict === 'wrong' && cn(verdictStyles.wrong, 'line-through'),
                verdict === 'missed' && 'border-dashed border-error underline decoration-error decoration-2',
              )}
              disabled={checked}
              key={position}
              onClick={() => toggle(token.index)}
              type="button"
            >
              {token.text}
            </button>
          )
        })}
      </p>
    </ExerciseFrame>
  )
}
