import { lidTest } from '@/features/exam/lid'
import { areaLevel, levelAreaPoints, type ExamLevel } from '@/features/exam/scoring'
import { dayNumber, type Day } from '../days'
import type { PlanGaps, WeightedKind } from '../plan'

/**
 * How ready a learner is for each area of the exam (#161), pure. Each area on its own: there is never one number for all.
 * Only first attempts count; a repeat of the same task or form is shown but says nothing about how ready one is.
 */

export const readinessAreas = ['hoeren', 'lesen', 'schreiben', 'sprechen', 'lid'] as const
export type ReadinessArea = (typeof readinessAreas)[number]

/** One result of an area. */
export interface Evidence {
  area: ReadinessArea
  day: Day
  /** Whether the learner had not seen the task or the form before. */
  first: boolean
  kind: 'letter' | 'lid-test' | 'mock' | 'paper' | 'practice' | 'sheet' | 'speaking'
  /** Out of `max`: items right, or points (a person's where they exist). */
  max: number
  points: number
}

/**
 * When an area has enough evidence to say anything: the newest first attempts are taken until they have this many items
 * (Hören, Lesen) or results (the rest). Fewer, and the area has "not enough data yet". This is the whole rule.
 */
export const ENOUGH = {
  hoeren: { items: 20 },
  lesen: { items: 20 },
  lid: { results: 1 },
  schreiben: { results: 2 },
  sprechen: { results: 3 },
} as const satisfies Record<ReadinessArea, { items: number } | { results: number }>

/**
 * The scale each area is shown on, with its lines. Schreiben and Sprechen have their official points. Hören and Lesen are
 * counted together in the exam, so each is shown in per cent, with the lines of the two together. "Leben in Deutschland"
 * has its pass line only, in its place of B1.
 */
export interface Lines {
  A2: null | number
  B1: number
  max: number
}

const share = (points: number, max: number) => (points * 100) / max

/** A tenth of a per cent below, as the points are: for showing only. The level is decided on the official points. */
const tenthBelow = (percent: number) => Math.floor(percent * 10 + 1e-9) / 10

export const linesOf: Record<ReadinessArea, Lines> = {
  hoeren: percentLines(),
  lesen: percentLines(),
  lid: { A2: null, B1: lidTest.pass, max: lidTest.generalQuestions + lidTest.stateQuestions },
  schreiben: { A2: levelAreaPoints.schreiben.A2, B1: levelAreaPoints.schreiben.B1, max: levelAreaPoints.schreiben.max },
  sprechen: { A2: levelAreaPoints.sprechen.A2, B1: levelAreaPoints.sprechen.B1, max: levelAreaPoints.sprechen.max },
}

/** The lines of Hören and Lesen together, in per cent, to show (44.4 % and 73.3 %). */
function percentLines(): Lines {
  const { A2, B1, max } = levelAreaPoints['hoeren-lesen']
  return { A2: tenthBelow(share(A2, max)), B1: tenthBelow(share(B1, max)), max: 100 }
}

const PERCENT_AREAS: readonly ReadinessArea[] = ['hoeren', 'lesen']

/** The smallest step of an area's points; the points are rounded down to it, so readiness never says more than there is. */
const stepOf: Record<ReadinessArea, number> = { hoeren: 1, lesen: 1, lid: 1, schreiben: levelAreaPoints.schreiben.step, sprechen: levelAreaPoints.sprechen.step }

export type ReadinessLevel = 'below' | ExamLevel | 'passed'

export interface ReadinessNow {
  /** To B1 (to the pass line of "Leben in Deutschland"); 0 once there. */
  gap: number
  level: ReadinessLevel
  points: number
}

export interface AreaReadiness {
  area: ReadinessArea
  /** Since a week ago, in the area's points; null unless both have enough evidence. */
  change: null | number
  lines: Lines
  /** Null: not enough data yet. */
  now: null | ReadinessNow
  /** Every result, the oldest first, on the area's scale. */
  results: { counts: boolean; day: Day; kind: Evidence['kind']; points: number }[]
}

/** The newest first attempts that meet the rule, or null when they don't. */
function newestEnough(evidence: readonly Evidence[], area: ReadinessArea): null | Evidence[] {
  const rule: { items: number } | { results: number } = ENOUGH[area]
  const taken: Evidence[] = []
  for (const each of [...evidence].reverse()) {
    taken.push(each)
    if ('items' in rule ? taken.reduce((sum, { max }) => sum + max, 0) >= rule.items : taken.length >= rule.results) return taken
  }
  return null
}

function levelOf(area: ReadinessArea, points: number): ReadinessLevel {
  const { A2, B1 } = linesOf[area]
  if (A2 === null) return points >= B1 ? 'passed' : 'below'
  return points >= B1 ? 'B1' : points >= A2 ? 'A2' : 'below-A2'
}

/**
 * Hören or Lesen: the level is decided as the exam does, on its 45 points rounded down (33 of 45 is B1, exactly on the
 * line). The share is shown in per cent, and the gap in the whole percentage points still to go to the line.
 */
function percentNow(right: number): ReadinessNow {
  const { B1, max } = levelAreaPoints['hoeren-lesen']
  const level = areaLevel('hoeren-lesen', Math.floor(right * max + 1e-9))
  const gap = level === 'B1' ? 0 : Math.max(1, Math.ceil(share(B1, max) - right * 100 - 1e-9))
  return { gap, level, points: tenthBelow(right * 100) }
}

function nowOf(area: ReadinessArea, counted: readonly Evidence[]): null | ReadinessNow {
  const taken = newestEnough(counted, area)
  if (!taken) return null
  const right = taken.reduce((sum, each) => sum + each.points, 0) / taken.reduce((sum, each) => sum + each.max, 0)
  if (PERCENT_AREAS.includes(area)) return percentNow(right)
  const { B1, max } = linesOf[area]
  const step = stepOf[area]
  const exact = right * max
  // A hair under a step, as 0.1 + 0.2 makes, is still the step.
  const points = Math.floor(exact / step + 1e-9) * step
  return { gap: Math.max(0, B1 - points), level: levelOf(area, points), points }
}

const WEEK = 7

/** Readiness of each area asked for, from its evidence in the order it came, the oldest first. */
export function readiness(evidence: readonly Evidence[], { areas, today }: { areas: readonly ReadinessArea[]; today: Day }): AreaReadiness[] {
  const inOrder = evidence.map((each, order) => ({ each, order })).sort((a, b) => a.each.day.localeCompare(b.each.day) || a.order - b.order).map(({ each }) => each)
  const weekAgo = dayNumber(today) - WEEK
  return areas.map((area) => {
    const own = inOrder.filter((each) => each.area === area)
    const counted = own.filter(({ first }) => first)
    const now = nowOf(area, counted)
    const then = nowOf(area, counted.filter(({ day }) => dayNumber(day) <= weekAgo))
    const { max } = linesOf[area]
    return {
      area,
      change: now && then ? now.points - then.points : null,
      lines: linesOf[area],
      now,
      results: own.map(({ day, first, kind, max: most, points }) => ({ counts: first, day, kind, points: Math.round((points / most) * max * 10) / 10 })),
    }
  })
}

/** The entry of the daily plan each area belongs to. */
const planKindOf = { hoeren: 'hoeren', lesen: 'lesen', lid: 'lid', schreiben: 'writing', sprechen: 'speaking' } as const satisfies Record<ReadinessArea, WeightedKind>

/** What the daily plan weighs (#161): for each area with enough data, the share of the way to B1 still to go. */
export function planGaps(areas: readonly AreaReadiness[]): PlanGaps {
  return Object.fromEntries(areas.flatMap(({ area, lines, now }) => (now ? [[planKindOf[area], now.gap / lines.B1]] : [])))
}
