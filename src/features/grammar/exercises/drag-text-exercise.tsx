'use client'

import { useTranslations } from 'next-intl'
import { useState, type DragEvent } from 'react'

import { cn } from '@/lib/cn'
import { ExactFeedback, ExerciseFrame, verdictStyles } from './exercise-frame'
import { gradeBlanks, type ExerciseResult } from './grading'
import { promptParts } from './model'
import type { GrammarExerciseViewModel } from './view-model'

const DRAG_TYPE = 'text/plain'

/**
 * Drag text: the given words go into the blanks. A word is dragged onto a
 * blank, or chosen and then its blank chosen (keyboard and touch); a word can
 * go into several blanks. Each blank is graded exactly.
 */
export function DragTextExercise({
  exercise,
  onResult,
}: {
  exercise: GrammarExerciseViewModel
  onResult?: (result: ExerciseResult) => void
}) {
  const t = useTranslations('ExercisePlayer')
  const [placed, setPlaced] = useState<(null | string)[]>(() => exercise.answers.map(() => null))
  const [selected, setSelected] = useState<null | string>(null)
  const [items, setItems] = useState<boolean[] | null>(null)
  const checked = items !== null

  const place = (blank: number, word: null | string) =>
    setPlaced((current) => current.map((entry, index) => (index === blank ? word : entry)))

  const chooseBlank = (blank: number) => {
    if (checked) return
    if (selected !== null) {
      place(blank, selected)
      setSelected(null)
    } else if (placed[blank] !== null) {
      place(blank, null)
    }
  }

  const drop = (blank: number) => (event: DragEvent) => {
    event.preventDefault()
    const word = event.dataTransfer.getData(DRAG_TYPE)
    if (!checked && exercise.options.includes(word)) {
      place(blank, word)
      setSelected(null)
    }
  }

  const check = () => {
    const graded = gradeBlanks(placed, exercise.answers)
    setItems(graded)
    setSelected(null)
    onResult?.({ correct: graded.every(Boolean), exerciseId: exercise.id, grading: 'exact', items: graded })
  }

  return (
    <ExerciseFrame
      checked={checked}
      exercise={exercise}
      feedback={<ExactFeedback items={items ?? []} />}
      notice={selected !== null ? t('selectedWord', { word: selected }) : null}
      onCheck={check}
      onTryAgain={() => setItems(null)}
    >
      <p className="mb-2 text-sm leading-6 text-muted">
        {t('dragHelp')}
      </p>
      <ul aria-label={t('dragWords')} className="mb-4 flex flex-wrap gap-2" lang="de">
        {exercise.options.map((word) => (
          <li key={word}>
            <button
              aria-pressed={selected === word}
              className={cn(
                'min-h-11 cursor-grab rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-base font-medium shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-default disabled:opacity-60',
                selected === word && 'border-brand-600 bg-brand-100 dark:bg-brand-900',
              )}
              disabled={checked}
              draggable={!checked}
              onClick={() => setSelected((current) => (current === word ? null : word))}
              onDragStart={(event) => event.dataTransfer.setData(DRAG_TYPE, word)}
              type="button"
            >
              {word}
            </button>
          </li>
        ))}
      </ul>
      <p className="text-lg leading-[2.8rem] text-foreground" lang="de">
        {promptParts(exercise.prompt).map((part, position) => {
          if (part.kind === 'text') return <span key={position}>{part.text}</span>
          const word = placed[part.index]
          const graded = items?.[part.index]
          return (
            <span className="inline-flex flex-wrap items-baseline gap-x-2" key={position}>
              <button
                aria-label={
                  word === null
                    ? t('emptyBlank', { number: part.index + 1 })
                    : t('filledBlank', { number: part.index + 1, word })
                }
                className={cn(
                  'mx-1 inline-flex min-h-10 min-w-20 items-center justify-center rounded-lg border-2 border-dashed border-border-strong bg-surface-muted/60 px-3 align-baseline text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus',
                  word !== null && 'border-solid bg-surface',
                  selected !== null && 'border-brand-500',
                  graded === true && verdictStyles.right,
                  graded === false && verdictStyles.wrong,
                )}
                onClick={() => chooseBlank(part.index)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={drop(part.index)}
                type="button"
              >
                {word ?? ' '}
              </button>
              {graded === false ? (
                <span className="text-sm font-semibold text-error">
                  {t('answerIs', { answer: exercise.answers[part.index].accepted[0] })}
                </span>
              ) : null}
            </span>
          )
        })}
      </p>
    </ExerciseFrame>
  )
}
