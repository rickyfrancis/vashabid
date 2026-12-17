import { levelAreas, type LevelArea } from './parts'

/**
 * The official points and levels of the exam, pure: answers → points →
 * a level for each level area → overall result. Points can also come from a person
 * who types them in.
 */

export const examLevels = ['below-A2', 'A2', 'B1'] as const
export type ExamLevel = (typeof examLevels)[number]

/** Per area: the most points, the points from which A2 and B1 are reached, and the smallest step. */
export const levelAreaPoints = {
  'hoeren-lesen': { A2: 20, B1: 33, max: 45, step: 1 },
  schreiben: { A2: 7, B1: 15, max: 20, step: 1 },
  sprechen: { A2: 35, B1: 75, max: 100, step: 0.5 },
} as const satisfies Record<LevelArea, { A2: number; B1: number; max: number; step: number }>

export const schreibenCriteria = { communication: 5, correctness: 5, task: 5, vocabulary: 5 } as const
export type SchreibenPoints = Record<keyof typeof schreibenCriteria, number>

/** Task completion per step (1A to 3), then the criteria for the whole of Sprechen. */
export const sprechenCriteria = {
  '1A': 5,
  '1B': 5,
  '2A': 10,
  '2B': 10,
  '3': 20,
  correctness: 15,
  fluency: 10,
  pronunciation: 10,
  vocabulary: 15,
} as const
export type SprechenPoints = Record<keyof typeof sprechenCriteria, number>

function checkPoints(what: string, points: number, max: number, step: number): number {
  if (!(points >= 0 && points <= max && Number.isInteger(points / step))) {
    throw new RangeError(`${what}: ${points} points; it must be 0 to ${max} in steps of ${step}`)
  }
  return points
}

function sum<Criterion extends string>(
  criteria: Record<Criterion, number>,
  points: Record<Criterion, number>,
  step: number,
): number {
  return (Object.keys(criteria) as Criterion[]).reduce(
    (total, criterion) => total + checkPoints(criterion, points[criterion], criteria[criterion], step),
    0,
  )
}

/** One point for every item answered as its right answer says, item by item in the same order. */
export function hoerenLesenPoints(
  rightAnswers: readonly string[],
  given: readonly (null | string | undefined)[],
): number {
  return rightAnswers.filter((answer, index) => given[index] === answer).length
}

export const schreibenPoints = (points: SchreibenPoints): number =>
  sum(schreibenCriteria, points, levelAreaPoints.schreiben.step)

export const sprechenPoints = (points: SprechenPoints): number =>
  sum(sprechenCriteria, points, levelAreaPoints.sprechen.step)

export function areaLevel(area: LevelArea, points: number): ExamLevel {
  const { A2, B1, max, step } = levelAreaPoints[area]
  checkPoints(area, points, max, step)
  if (points >= B1) return 'B1'
  return points >= A2 ? 'A2' : 'below-A2'
}

/**
 * The overall result. B1 since 1 November 2026 (§ 10 (1) IntTestV): B1 in
 * Sprechen and in Hören/Lesen or Schreiben, and at least A2 in the remaining
 * one. A2 (exam handbook, 7.2): at least A2 in Sprechen and in one other area.
 */
export function overallResult(levels: Record<LevelArea, ExamLevel>): ExamLevel {
  const written = [levels['hoeren-lesen'], levels.schreiben]
  if (levels.sprechen === 'B1' && written.includes('B1') && !written.includes('below-A2')) return 'B1'
  if (levels.sprechen !== 'below-A2' && written.some((level) => level !== 'below-A2')) return 'A2'
  return 'below-A2'
}

export interface ExamResult {
  areas: Record<LevelArea, { level: ExamLevel; max: number; points: number }>
  overall: ExamLevel
}

/** Points per area, counted or typed in, to levels and the overall result. */
export function examResult(points: Record<LevelArea, number>): ExamResult {
  const areas = Object.fromEntries(
    levelAreas.map((area) => [
      area,
      { level: areaLevel(area, points[area]), max: levelAreaPoints[area].max, points: points[area] },
    ]),
  ) as ExamResult['areas']
  return {
    areas,
    overall: overallResult({
      'hoeren-lesen': areas['hoeren-lesen'].level,
      schreiben: areas.schreiben.level,
      sprechen: areas.sprechen.level,
    }),
  }
}
