import { levelAreas, type LevelArea } from '@/features/exam/parts'
import { areaLevel, levelAreaPoints, overallResult, type ExamLevel } from '@/features/exam/scoring'
import type { Day } from '../days'
import { latinDigits } from '../latin-digits'
import { isDay } from '../profile-input'

/** Points per level area; null for a part that was not done. */
export type PaperPoints = Record<LevelArea, null | number>

/** A practice exam done on paper, with the points the learner typed in. */
export interface Paper {
  day: Day
  name: null | string
  points: PaperPoints
}

export type PaperErrors = Partial<Record<'day' | 'name' | 'points' | LevelArea, true>>

export const MAX_NAME_LENGTH = 80

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

/** A number as written with a point or, as in German, with a comma; the scoring says whether it can be. */
function pointsIn(value: string, area: LevelArea): number {
  if (!/^\d{1,3}(?:[.,]\d)?$/.test(value)) throw new RangeError('no points')
  const points = Number(value.replace(',', '.'))
  areaLevel(area, points)
  return points
}

export function parsePaper(form: FormData, today: Day): { errors: PaperErrors } | { paper: Paper } {
  const errors: PaperErrors = {}
  const points: PaperPoints = { 'hoeren-lesen': null, schreiben: null, sprechen: null }
  const typed = levelAreas.filter((area) => text(form, area) !== '')
  for (const area of typed) {
    try {
      points[area] = pointsIn(latinDigits(text(form, area)), area)
    } catch {
      errors[area] = true
    }
  }
  if (typed.length === 0) errors.points = true

  const day = text(form, 'day')
  if (!isDay(day) || day > today) errors.day = true
  const name = text(form, 'name')
  if (name.length > MAX_NAME_LENGTH) errors.name = true

  return Object.keys(errors).length > 0 ? { errors } : { paper: { day, name: name || null, points } }
}

export interface PaperAreaResult {
  level: ExamLevel
  max: number
  /** The next level and the points to it; null with B1. */
  missing: { level: ExamLevel; points: number } | null
  points: number
}

export interface PaperResult {
  areas: Record<LevelArea, null | PaperAreaResult>
  /** The shortest way to B1 overall, none with B1; null without an overall result. */
  missingForB1: { area: LevelArea; level: ExamLevel; points: number }[] | null
  /** Null when a part was not done. */
  overall: ExamLevel | null
}

/** The levels from this one up, with the points each begins with. */
const levelsFrom = (area: LevelArea, points: number): { level: ExamLevel; points: number }[] => {
  const { A2, B1 } = levelAreaPoints[area]
  return [{ level: areaLevel(area, points), points }, ...(points < A2 ? [{ level: 'A2' as const, points: A2 }] : []), ...(points < B1 ? [{ level: 'B1' as const, points: B1 }] : [])]
}

/**
 * Of all ways to raise the areas with which the scoring says B1, the one with the least to gain, each area's points
 * measured by its maximum. So the rule for B1 stands in the scoring alone.
 */
function shortestWayToB1(points: Record<LevelArea, number>): NonNullable<PaperResult['missingForB1']> {
  const [first, second, third] = levelAreas.map((area) => levelsFrom(area, points[area]).map((to) => ({ area, level: to.level, points: to.points - points[area] })))
  const ways = first.flatMap((a) => second.flatMap((b) => third.map((c) => [a, b, c])))
  const effort = (way: (typeof ways)[number]) => way.reduce((sum, step) => sum + step.points / levelAreaPoints[step.area].max, 0)
  const [shortest] = ways
    .filter((way) => overallResult(Object.fromEntries(way.map(({ area, level }) => [area, level])) as Record<LevelArea, ExamLevel>) === 'B1')
    .sort((a, b) => effort(a) - effort(b))
  return shortest.filter((step) => step.points > 0)
}

function areaResult(area: LevelArea, points: null | number): null | PaperAreaResult {
  if (points === null) return null
  const [now, next] = levelsFrom(area, points)
  return { level: now.level, max: levelAreaPoints[area].max, missing: next ? { level: next.level, points: next.points - points } : null, points }
}

export function paperResult(points: PaperPoints): PaperResult {
  const areas = Object.fromEntries(levelAreas.map((area) => [area, areaResult(area, points[area])])) as PaperResult['areas']
  const { 'hoeren-lesen': hoerenLesen, schreiben, sprechen } = areas
  if (!hoerenLesen || !schreiben || !sprechen) return { areas, missingForB1: null, overall: null }
  return {
    areas,
    missingForB1: shortestWayToB1({ 'hoeren-lesen': hoerenLesen.points, schreiben: schreiben.points, sprechen: sprechen.points }),
    overall: overallResult({ 'hoeren-lesen': hoerenLesen.level, schreiben: schreiben.level, sprechen: sprechen.level }),
  }
}
