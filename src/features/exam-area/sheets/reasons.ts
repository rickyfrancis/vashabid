import { questionOf } from './table'

/** Why an answer was wrong (#259), as the learner says: one for each wrong answer of a finished sheet, if they like. */
export const reasonKeys = ['unknown-word', 'too-fast', 'trap', 'misread', 'guessed'] as const
export type Reason = (typeof reasonKeys)[number]
/** By number. */
export type Reasons = Record<string, Reason>

export interface ReasonCount {
  count: number
  reason: Reason
}

/** What a question can have: only a recording of Hören can be too fast. */
export const reasonsFor = (number: number): readonly Reason[] => {
  const area = questionOf(number)?.area
  if (!area) return []
  return area === 'hoeren' ? reasonKeys : reasonKeys.filter((reason) => reason !== 'too-fast')
}

export const isReasonFor = (number: number, value: unknown): value is Reason => (reasonsFor(number) as readonly unknown[]).includes(value)

/** As stored: what is no reason of its question is left out. */
export function parseReasons(json: unknown): Reasons {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return {}
  return Object.fromEntries(Object.entries(json).filter((entry): entry is [string, Reason] => isReasonFor(Number(entry[0]), entry[1])))
}

/** The reasons of the answers that are wrong: a question that is right has none. */
export const reasonsOfWrong = (reasons: Reasons, results: Record<string, boolean>): Reasons =>
  Object.fromEntries(Object.entries(reasons).filter(([number]) => results[number] === false))

/** The reasons that came up, each with its count, always in the same order: a row does not move under a tap. */
const counted = (countOf: (reason: Reason) => number): ReasonCount[] => reasonKeys.map((reason) => ({ count: countOf(reason), reason })).filter(({ count }) => count > 0)

const timesIn = (reasons: Reasons, reason: Reason) => Object.values(reasons).filter((each) => each === reason).length

/** How often each reason came up. */
export const countReasons = (of: readonly Reasons[]): ReasonCount[] => counted((reason) => of.reduce((sum, reasons) => sum + timesIn(reasons, reason), 0))

/** A count of many sheets in which one sheet's reasons were `was` and are `now`. */
export const recounted = (all: readonly ReasonCount[], was: Reasons, now: Reasons): ReasonCount[] =>
  counted((reason) => (all.find((each) => each.reason === reason)?.count ?? 0) - timesIn(was, reason) + timesIn(now, reason))
