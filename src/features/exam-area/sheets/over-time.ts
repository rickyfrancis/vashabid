import { levelAreaPoints } from '@/features/exam/scoring'
import type { Day } from '../days'
import { questionsOf, sheetParts, type SheetPart } from './table'

/**
 * How the Teile of Hören and Lesen went over time on answer sheets (#259), pure. From first tries only, without the
 * sheets left out: a repeat of a test says little of how ready one is.
 */

/** A finished sheet, as far as it counts. */
export interface CountedSheet {
  day: Day
  /** The Teile it tried for the first time (`firstTries`); no others count. */
  firstParts: readonly SheetPart[]
  id: number
  leftOut: boolean
  results: Record<string, boolean>
}

/** What one sheet had of one Teil. */
export interface TeilPoint {
  day: Day
  right: number
  sheet: number
  total: number
}

export interface TeilOverTime {
  /** What the newest sheets have of the Teil; null where that is too little to say anything. */
  ofLate: null | { right: number; total: number }
  part: SheetPart
  /** The oldest first. */
  points: TeilPoint[]
}

/** The newest sheets are taken until they have this many questions of the Teil. */
export const OF_LATE = 12
/** With fewer questions than this, a Teil has not enough yet. */
export const ENOUGH_OF_TEIL = 8

/** In the order the sheets came: by day, then as they were begun. */
const inOrder = (sheets: readonly CountedSheet[]) => [...sheets].sort((one, other) => one.day.localeCompare(other.day) || one.id - other.id)

function ofLateOf(points: readonly TeilPoint[]): TeilOverTime['ofLate'] {
  let [right, total] = [0, 0]
  for (const point of [...points].reverse()) {
    right += point.right
    total += point.total
    if (total >= OF_LATE) break
  }
  return total >= ENOUGH_OF_TEIL ? { right, total } : null
}

/** Every Teil a counted sheet had, in the sheet's order. */
export function teileOverTime(sheets: readonly CountedSheet[]): TeilOverTime[] {
  const counted = inOrder(sheets).filter(({ leftOut }) => !leftOut)
  return sheetParts.flatMap((part) => {
    const points = counted
      .filter(({ firstParts }) => firstParts.includes(part))
      .map(({ day, id, results }) => {
        const own = questionsOf([part])
        return { day, right: own.filter(({ number }) => results[number] === true).length, sheet: id, total: own.length }
      })
    return points.length > 0 ? [{ ofLate: ofLateOf(points), part, points }] : []
  })
}

const { B1, max } = levelAreaPoints['hoeren-lesen']
/** Whether a share is under the B1 line, 33 of 45. Multiplied out, so that a share on the line is not a hair under it. */
export const isBelowB1 = (right: number, total: number) => right * max < total * B1

/** The Teil that is weakest of late: the lowest share of those with enough, where it is under the B1 line. */
export function weakestOf(teile: readonly TeilOverTime[]): null | (TeilOverTime & { ofLate: { right: number; total: number } }) {
  const enough = teile.filter((teil): teil is TeilOverTime & { ofLate: { right: number; total: number } } => teil.ofLate !== null && isBelowB1(teil.ofLate.right, teil.ofLate.total))
  // The lowest share; of two alike, the one with more behind it.
  const [weakest] = enough.sort((one, other) => one.ofLate.right / one.ofLate.total - other.ofLate.right / other.ofLate.total || other.ofLate.total - one.ofLate.total)
  return weakest ?? null
}
