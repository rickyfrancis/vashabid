import type { ExamPart } from '@/features/exam/parts'
import { hoerenLesenPoints } from '@/features/exam/scoring'
import type { ExamItemView } from '@/features/exam/types'

/**
 * The rules for doing an exam task that has exam items (*Hören*, *Lesen*) on the screen (#139), pure: what can be an
 * answer, what is right, and the time under exam conditions. Items are named by their place in the task, from 0.
 */
export const attemptModes = ['practice', 'exam'] as const
export type AttemptMode = (typeof attemptModes)[number]

/** Answers by item; null for one that was emptied again. */
export type GivenAnswers = Record<string, null | string>
/** Whether each item that was asked is right. */
export type ItemResults = Record<string, boolean>

/** What the rules need to know of a task. `targets`: how many ads or statements there are to match. */
export interface AnswerableTask {
  items: readonly ExamItemView[]
  part: ExamPart
  targets: number
}

export const NONE_FITS = 'x'
export const trueFalseAnswers = ['richtig', 'falsch'] as const

export const letterOf = (index: number): string => String.fromCharCode('a'.charCodeAt(0) + index)
const letters = (count: number) => Array.from({ length: count }, (_, index) => letterOf(index))

export function acceptedAnswers(item: ExamItemView, { part, targets }: Pick<AnswerableTask, 'part' | 'targets'>): string[] {
  if (item.type === 'choice') return letters(item.options.length)
  if (item.type === 'true-false') return [...trueFalseAnswers]
  return [...letters(targets), ...(part === 'lesen-2' ? [NONE_FITS] : [])]
}

/** Of what the browser sends, the answers that can be ones to the items of this attempt. */
export function cleanChanges(sent: unknown, task: AnswerableTask, asked: readonly number[]): GivenAnswers {
  if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) return {}
  const changes = sent as Record<string, unknown>
  return Object.fromEntries(
    asked.flatMap((index) => {
      const item = task.items[index]
      const answer = changes[index]
      if (!item || answer === undefined) return []
      return answer === null || acceptedAnswers(item, task).includes(answer as string) ? [[String(index), answer as null | string]] : []
    }),
  )
}

/** An item without an answer is wrong, as in the exam. One that the task does not have any more is neither. */
export function graded(asked: readonly number[], rightAnswers: readonly string[], given: GivenAnswers): ItemResults {
  return Object.fromEntries(asked.filter((index) => index < rightAnswers.length).map((index) => [index, hoerenLesenPoints([rightAnswers[index]], [given[index]]) === 1]))
}

/** Of the answers somebody gave, those the result was not made with. */
export const notCounted = (given: GivenAnswers, counted: GivenAnswers): GivenAnswers =>
  Object.fromEntries(Object.entries(given).filter(([item, answer]) => answer !== (counted[item] ?? null)))

/**
 * The minutes for one task under exam conditions. The exam gives 45 minutes for all of *Lesen*; how they are shared out
 * here is ours. The three texts of Teil 3 have their minutes each.
 */
export const minutesUnderExamConditions: Partial<Record<ExamPart, number>> = {
  'lesen-1': 8,
  'lesen-2': 10,
  'lesen-3': 4,
  'lesen-4': 7,
  'lesen-5': 8,
}

/** The last answer is on its way when the time ends, and the page's clock ends a moment before the server's. */
export const GRACE_MS = 5000

export function deadlineFor(part: ExamPart, begun: Date): Date {
  const minutes = minutesUnderExamConditions[part]
  if (minutes === undefined) throw new Error(`No time under exam conditions for ${part}`)
  return new Date(begun.getTime() + minutes * 60_000)
}

export const msLeft = (deadline: Date, now: Date): number => Math.max(0, deadline.getTime() - now.getTime())

/** The earliest deadline that still takes answers now. */
export const earliestOpenDeadline = (now: Date): Date => new Date(now.getTime() - GRACE_MS)
export const isOver = (deadline: Date | null, now: Date): boolean => deadline !== null && deadline < earliestOpenDeadline(now)
/** Whether the end of the time ended an attempt, and not the learner. */
export const endedByTime = (deadline: Date | null, finished: Date): boolean => deadline !== null && finished.getTime() > deadline.getTime() - GRACE_MS
