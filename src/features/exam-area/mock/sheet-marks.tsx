'use client'

import type { ExamPart } from '@/features/exam/parts'
import { NONE_FITS, trueFalseAnswers } from '../item-tasks/rules'
import type { SheetLook } from '../sheets/looks'
import { sheetParts, type SheetPart, type SheetQuestion } from '../sheets/table'
import { Paper } from '../sheets/ui/paper'
import { QuestionRow } from '../sheets/ui/question-row'

/** An item of a mock exam as the answer sheet needs it: its number, its Teil and what can be marked. */
export interface MarkedItem {
  choices: string[]
  number: number
  part: ExamPart
}

const kindOf = (choices: readonly string[]): SheetQuestion['kind'] =>
  choices.includes(trueFalseAnswers[0]) ? 'rf' : choices.includes(NONE_FITS) ? 'ax' : choices.length > 3 ? 'af' : 'abc'

const toQuestion = ({ choices, number, part }: MarkedItem): SheetQuestion => ({
  area: part.split('-')[0] as SheetQuestion['area'],
  kind: kindOf(choices),
  letters: choices,
  number,
  part: part as SheetPart,
  teil: Number(part.split('-')[1]),
})

/**
 * The items of a mock exam on the answer sheet (#261): its own numbers and boxes, as the form of the mock has them, on
 * the paper of the exam. A tap crosses a box and a tap on the crossed box takes the cross away: what is marked here can
 * be changed as often as an answer can, and only the crosses count.
 */
export function SheetMarks({ disabled = false, items, look, onMark, values }: {
  disabled?: boolean
  items: readonly MarkedItem[]
  look: SheetLook
  onMark: (number: number, choice: null | string) => void
  values: Readonly<Record<string, null | string | undefined>>
}) {
  const questions = items.map(toQuestion)
  return (
    <Paper
      look={look}
      parts={sheetParts.filter((part) => questions.some((question) => question.part === part))}
      questions={questions}
      row={(question) => (
        <QuestionRow
          box={(letter) => ({ disabled, state: values[question.number] === letter ? 'crossed' : 'empty' })}
          onTap={(letter) => onMark(question.number, values[question.number] === letter ? null : letter)}
          question={question}
        />
      )}
      signedAt={null}
    />
  )
}
