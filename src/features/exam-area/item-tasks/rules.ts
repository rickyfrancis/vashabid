import type { ExamPart } from '@/features/exam/parts'
import { hoerenLesenPoints } from '@/features/exam/scoring'
import type { ExamItemView } from '@/features/exam/types'

/**
 * The rules for doing an exam task that has exam items (*Hören*, *Lesen*) on the screen (#139), pure: what can be an
 * answer, what is right, and the time under exam conditions. Items are named by their place in the task, from 0.
 */
export const attemptModes = ['practice', 'exam'] as const
export type AttemptMode = (typeof attemptModes)[number]

/** Answers by item; null for one that was emptied again. An answer sheet (#256) keeps more than a letter for each. */
export type GivenAnswers<Value = null | string> = Record<string, Value>
/** When each answer was given, in ms. */
export type AnsweredAt = Record<string, number>
/** The answers of an attempt as the server has them. */
export interface KeptAnswers<Value = null | string> {
  answeredAt: AnsweredAt
  answers: GivenAnswers<Value>
}
/**
 * An answer as a page gives it. `at` is when, by the server's clock, and always more than any `at` the page knows for
 * this item. So among two windows and requests that arrive late, the answer given last counts.
 */
export interface Change<Value = null | string> {
  answer: Value
  at: number
}
export type Changes<Value = null | string> = Record<string, Change<Value>>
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
export function cleanChanges(sent: unknown, task: AnswerableTask, asked: readonly number[]): Changes {
  if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) return {}
  return Object.fromEntries(
    asked.flatMap((index) => {
      const item = task.items[index]
      const { answer, at } = ((sent as Record<string, unknown>)[index] ?? {}) as Partial<Change>
      if (!item || answer === undefined || !Number.isSafeInteger(at) || at! <= 0) return []
      return answer === null || acceptedAnswers(item, task).includes(answer) ? [[String(index), { answer, at: at! }]] : []
    }),
  )
}

/** What the server has after these changes: an older one than it has does not replace anything. */
export function withChanges<Value = null | string>({ answeredAt, answers }: KeptAnswers<Value>, changes: Changes<Value>): KeptAnswers<Value> {
  const newer = Object.entries(changes).filter(([item, { at }]) => at >= (answeredAt[item] ?? 0))
  return {
    answeredAt: { ...answeredAt, ...Object.fromEntries(newer.map(([item, { at }]) => [item, at])) },
    answers: { ...answers, ...Object.fromEntries(newer.map(([item, { answer }]) => [item, answer])) },
  }
}

/** What a hand-in keeps of an attempt: the last changes only if they are in time, and when it ended. */
export function atHandIn(before: KeptAnswers, deadline: Date | null, changes: Changes, now: Date): KeptAnswers & { end: Date } {
  return { ...(isOver(deadline, now) ? before : withChanges(before, changes)), end: deadline !== null && deadline < now ? deadline : now }
}

/**
 * The changes that the server still has to get: it has neither exactly them nor newer ones. `same` says whether two
 * answers are one, where an answer is more than a letter.
 */
export function notKept<Value = null | string>(changes: Changes<Value>, { answeredAt, answers }: KeptAnswers<Value>, same: (one: Value, other: Value) => boolean = Object.is): Changes<Value> {
  return Object.fromEntries(
    Object.entries(changes).filter(([item, { answer, at }]) => {
      const keptAt = answeredAt[item] ?? 0
      return keptAt < at || (keptAt === at && !same(answers[item], answer))
    }),
  )
}

/** Of the changes a page made, the answers the result was not made with, unless a newer one took their place. */
export const notCounted = (changes: Changes, result: KeptAnswers): GivenAnswers =>
  Object.fromEntries(Object.entries(notKept(changes, result)).flatMap(([item, { answer }]) => (answer === (result.answers[item] ?? null) ? [] : [[item, answer]])))

/** An item without an answer is wrong, as in the exam. One that the task does not have any more is neither. */
export function graded(asked: readonly number[], rightAnswers: readonly string[], given: GivenAnswers): ItemResults {
  return Object.fromEntries(asked.filter((index) => index < rightAnswers.length).map((index) => [index, hoerenLesenPoints([rightAnswers[index]], [given[index]]) === 1]))
}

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

/**
 * Hören under exam conditions (#146), as the maintainer decided: 10 seconds to read each item before its text and 10 to
 * answer after it. The exam plays every text once.
 */
export const SECONDS_TO_READ_AN_ITEM = 10
export const SECONDS_TO_ANSWER_AN_ITEM = 10
/** The items of a listening task, by part: the time to read and to answer follows from them. */
export const listeningItems: Partial<Record<ExamPart, number>> = { 'hoeren-1': 1, 'hoeren-2': 1, 'hoeren-3': 2, 'hoeren-4': 3 }

export interface ListeningTime {
  answeringMs: number
  readingMs: number
  recordingMs: number
}

export function listeningTime(part: ExamPart, recordingSeconds: number): ListeningTime {
  const items = listeningItems[part]
  if (items === undefined) throw new Error(`${part} is no part of Hören`)
  return { answeringMs: items * SECONDS_TO_ANSWER_AN_ITEM * 1000, readingMs: items * SECONDS_TO_READ_AN_ITEM * 1000, recordingMs: Math.round(recordingSeconds * 1000) }
}

/** The end under exam conditions: the minutes of a reading task, or for a listening task its reading, recording and answering time. */
export function deadlineFor(part: ExamPart, begun: Date, recordingSeconds?: number): Date {
  if (listeningItems[part] !== undefined) {
    if (recordingSeconds === undefined) throw new Error(`A listening task's time needs the length of its recording`)
    const { answeringMs, readingMs, recordingMs } = listeningTime(part, recordingSeconds)
    return new Date(begun.getTime() + readingMs + recordingMs + answeringMs)
  }
  const minutes = minutesUnderExamConditions[part]
  if (minutes === undefined) throw new Error(`No time under exam conditions for ${part}`)
  return new Date(begun.getTime() + minutes * 60_000)
}

export const msLeft = (deadline: Date, now: Date): number => Math.max(0, deadline.getTime() - now.getTime())

/** Whether answers are refused: the time is over, and the grace too. */
export const isOver = (deadline: Date | null, now: Date): boolean => deadline !== null && deadline.getTime() + GRACE_MS < now.getTime()
/** Whether the end of the time ended an attempt, and not the learner. */
export const endedByTime = (deadline: Date | null, finished: Date): boolean => deadline !== null && finished.getTime() > deadline.getTime() - GRACE_MS

/**
 * Whether an attempt that is over was practice the learner finished (#170): with an answer, and by their own hand-in, not
 * by the end of the time. Only such a one ticks the plan of the day, at the hand-in and when a plan begins later.
 */
export const finishedByLearner = (answers: GivenAnswers, deadline: Date | null, finished: Date): boolean =>
  !endedByTime(deadline, finished) && Object.values(answers).some((answer) => answer !== null && answer !== '')
