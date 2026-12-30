'use client'

import type { KeyEntry } from '../check'
import { boxState, type Mark } from '../pen'
import { acceptedLetters, type SheetQuestion } from '../table'
import { QuestionRow } from './question-row'

/**
 * A question after the hand-in, in the check, its correction and the result: whether the answer is wrong, and which box
 * would have been right. `onToggle` and `onRight` are left out where that can not be changed.
 */
export function JudgedRow({ follows, knownWrong, mark, onRight, onToggle, question, right, tone, wrong }: {
  /** The cross is the learner's own word: of richtig and falsch the other one then follows from a wrong answer. */
  follows: boolean
  /** Letters that can not be the right one. */
  knownWrong?: KeyEntry
  mark: Mark
  /** Another box than the cross: it is the right one, or with null no longer. */
  onRight?: (letter: null | string) => void
  /** The cross: wrong or not. */
  onToggle?: () => void
  question: SheetQuestion
  right: null | string
  tone?: 'good' | 'wrong'
  wrong: boolean
}) {
  const { answer } = mark
  const isPair = question.kind === 'rf' && answer !== null
  // Not said by every wrong answer: one can also be wrong because nothing was confirmed of it (#261).
  const shown = isPair && follows && wrong ? acceptedLetters(question.number).find((letter) => letter !== answer)! : right
  const excluded = knownWrong && 'wrong' in knownWrong ? knownWrong.wrong : []
  return (
    <QuestionRow
      box={(letter) => ({
        disabled: letter === answer ? !onToggle : !onRight || !wrong || (isPair && shown !== null) || excluded.includes(letter),
        isKey: letter === shown,
        state: boxState(mark, letter),
      })}
      onTap={(letter) => (letter === answer ? onToggle?.() : onRight?.(right === letter ? null : letter))}
      question={question}
      tone={tone}
    />
  )
}
