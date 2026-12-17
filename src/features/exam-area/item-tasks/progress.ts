import type { ExamPart } from '@/features/exam/parts'
import { dayNumber, dayOfStored, type Day } from '../days'
import type { ItemResults } from './rules'

/**
 * What finished attempts say (#139), pure: which items to do again and when, how many were right at first try, and which
 * part needs practice most.
 */
export interface FinishedAttempt {
  /** The day it was finished. */
  day: Day
  /** 1: the learner had never seen the task. */
  number: number
  part: ExamPart
  results: ItemResults
  task: null | number
}

const daysAfter = (day: Day, days: number): Day => dayOfStored(new Date((dayNumber(day) + days) * 86_400_000).toISOString())

/** A wrong item comes back after this many days; right then, once more after the next number. */
const COMES_BACK_AFTER = [3, 10]

/**
 * The items of one task to do again, each with the day from which it is time. This is the whole rule: wrong begins it,
 * right on or after the day takes a step, and right before the day changes nothing.
 */
export function againOn(attempts: readonly FinishedAttempt[]): Record<string, Day> {
  const waiting: Record<string, { from: Day; step: number }> = {}
  for (const { day, results } of [...attempts].sort((a, b) => a.day.localeCompare(b.day) || a.number - b.number)) {
    for (const [item, isRight] of Object.entries(results)) {
      const now = waiting[item]
      if (isRight && (!now || day < now.from)) continue
      const step = isRight ? now.step + 1 : 0
      if (step < COMES_BACK_AFTER.length) waiting[item] = { from: daysAfter(day, COMES_BACK_AFTER[step]), step }
      else delete waiting[item]
    }
  }
  return Object.fromEntries(Object.entries(waiting).map(([item, { from }]) => [item, from]))
}

/** Under this many items the share of right ones says nothing. */
const ENOUGH_ITEMS = 10

export interface FirstTry {
  isEnough: boolean
  right: number
  total: number
}

/** How many items of a part were right in tasks the learner had never seen before. */
export function firstTry(attempts: readonly FinishedAttempt[], part: ExamPart): FirstTry {
  const results = attempts.filter((attempt) => attempt.part === part && attempt.number === 1).flatMap((attempt) => Object.values(attempt.results))
  return { isEnough: results.length >= ENOUGH_ITEMS, right: results.filter(Boolean).length, total: results.length }
}

/**
 * Of parts with tasks, the one to practise next: where there is something new or to do again, then one that is not known
 * well enough, the least known first, then the one with the smallest share right at first try.
 */
export function partToPractise<Part extends ExamPart>(parts: readonly { firstTry: FirstTry; hasNew: boolean; part: Part }[]): null | Part {
  const need = ({ firstTry: { isEnough, right, total } }: (typeof parts)[number]) => (isEnough ? 1 + right / total : total / ENOUGH_ITEMS)
  const [first] = [...parts].sort((a, b) => Number(b.hasNew) - Number(a.hasNew) || need(a) - need(b))
  return first?.part ?? null
}
