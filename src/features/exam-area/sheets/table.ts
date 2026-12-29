import type { ExamPart } from '@/features/exam/parts'
import { letterOf, NONE_FITS, trueFalseAnswers } from '../item-tasks/rules'

/**
 * The exam's answer sheet (#256) in one table: the questions 1 to 45 of the written exam, each with its area, its Teil,
 * the kind of its answer and the boxes it has. The sheet is drawn, checked and scored from it and from nothing else.
 */
export const sheetAreas = ['hoeren', 'lesen'] as const
export type SheetArea = (typeof sheetAreas)[number]
export type SheetPart = Extract<ExamPart, `${SheetArea}-${number}`>

/** `abc`: three options; `rf`: richtig or falsch; `af`: six statements; `ax`: eight ads, or none of them (x). */
export type AnswerKind = 'abc' | 'af' | 'ax' | 'rf'

export interface SheetQuestion {
  area: SheetArea
  kind: AnswerKind
  /** The boxes, as the sheet names them: what an answer can be. */
  letters: readonly string[]
  number: number
  part: SheetPart
  teil: number
}

const firstLetters = (count: number) => Array.from({ length: count }, (_, index) => letterOf(index))
const boxes: Record<AnswerKind, readonly string[]> = {
  abc: firstLetters(3),
  af: firstLetters(6),
  ax: [...firstLetters(8), NONE_FITS],
  rf: trueFalseAnswers,
}

/** Each Teil with how many questions it has and their kinds: two kinds alternate. */
const layout: readonly { kinds: readonly AnswerKind[]; part: SheetPart; size: number }[] = [
  { kinds: ['abc'], part: 'hoeren-1', size: 4 },
  { kinds: ['abc'], part: 'hoeren-2', size: 5 },
  { kinds: ['rf', 'abc'], part: 'hoeren-3', size: 8 },
  { kinds: ['af'], part: 'hoeren-4', size: 3 },
  { kinds: ['abc'], part: 'lesen-1', size: 5 },
  { kinds: ['ax'], part: 'lesen-2', size: 5 },
  { kinds: ['rf', 'abc'], part: 'lesen-3', size: 6 },
  { kinds: ['rf'], part: 'lesen-4', size: 3 },
  { kinds: ['abc'], part: 'lesen-5', size: 6 },
]

export const sheetParts: readonly SheetPart[] = layout.map(({ part }) => part)

export const sheetQuestions: readonly SheetQuestion[] = layout
  .flatMap(({ kinds, part, size }) => Array.from({ length: size }, (_, index) => ({ kind: kinds[index % kinds.length], part })))
  .map(({ kind, part }, at) => ({
    area: part.split('-')[0] as SheetArea,
    kind,
    letters: boxes[kind],
    number: at + 1,
    part,
    teil: Number(part.split('-')[1]),
  }))

export const questionOf = (number: number): null | SheetQuestion => sheetQuestions[number - 1] ?? null

/** The answers a question takes; none where the sheet has no such question. */
export const acceptedLetters = (number: number): readonly string[] => questionOf(number)?.letters ?? []

/** The questions of these Teile, in the sheet's order. */
export const questionsOf = (parts: readonly SheetPart[]): SheetQuestion[] => sheetQuestions.filter(({ part }) => parts.includes(part))
