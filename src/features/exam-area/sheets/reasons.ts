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

/** How often each reason came up, the most frequent first. */
export function countReasons(of: readonly Reasons[]): ReasonCount[] {
  const all = of.flatMap((reasons) => Object.values(reasons))
  return reasonKeys
    .map((reason) => ({ count: all.filter((each) => each === reason).length, reason }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count)
}
