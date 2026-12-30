import { LETTER_POINTS, MAX_NOTE_LENGTH, storable } from '../writing/letter'

/**
 * A letter task of a test from outside, as the learner pastes it (#260): the situation and its four points, plain text.
 * It is the learner's own, for their own letter, and in no list of tasks (ADR 0014).
 */
export interface LetterTaskText {
  points: string[]
  situation: string
}

/** A test has task A alone, or A and B as in the exam; the box on the sheet says which one was written. */
export const letterChoices = ['a', 'b'] as const
export type LetterChoice = (typeof letterChoices)[number]

/** A situation is a few sentences in the exam; a point is as long as a note of the learner's. */
export const maxTaskLengths = { point: MAX_NOTE_LENGTH, situation: 1000 } as const

const textOf = (value: unknown, max: number): null | string => {
  const text = typeof value === 'string' ? value.trim() : ''
  return text === '' || text.length > max ? null : storable(text)
}

function taskOf(sent: unknown): LetterTaskText | null {
  const { points, situation } = (typeof sent === 'object' && sent !== null ? sent : {}) as Record<string, unknown>
  const read = textOf(situation, maxTaskLengths.situation)
  if (!read || !Array.isArray(points) || points.length !== LETTER_POINTS) return null
  const all = points.map((point) => textOf(point, maxTaskLengths.point))
  return all.every((point) => point !== null) ? { points: all, situation: read } : null
}

/** What was sent or stored, if it is one or two whole tasks. */
export function parseLetterTasks(sent: unknown): LetterTaskText[] | null {
  if (!Array.isArray(sent) || sent.length < 1 || sent.length > letterChoices.length) return null
  const tasks = sent.map(taskOf)
  return tasks.every((task) => task !== null) ? tasks : null
}
