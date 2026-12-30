import { sql } from '@payloadcms/db-postgres/drizzle'

import { gradeOf, type StoredVerdict } from './grade'
import type { StoredPersonPoints } from './person/points'

/** A row of `exam_submissions`, as far as its points go. */
type Row = Record<string, unknown>

/** The points of a letter: a person's where they exist (#157), else the AI's grade; none for one too short to be read. */
export function letterPoints(row: Row): null | number {
  const person = row.person_points as null | StoredPersonPoints
  if (person) return Object.values(person.points).reduce((sum, points) => sum + points, 0)
  const verdict = row.verdict as null | StoredVerdict
  if (row.state !== 'done' || !verdict || 'tooShort' in verdict) return null
  return gradeOf(verdict).points
}

/** Whether a row of `exam_submissions` has anything but space in its text, as the column `written`: for what need not read it. */
export const writtenColumn = sql`"text" ~ '[^[:space:]]' AS "written"`

/**
 * The letter of a handed-in answer sheet, as far as counting goes (#260). It is written where something stands on the
 * lines, or a person gave it points, as for one written on paper. Any other is no try and has no points.
 */
export interface SheetLetter {
  points: null | number
  written: boolean
}

export function sheetLetterOf(row: Row): SheetLetter {
  const written = Boolean(row.written) || Boolean(row.person_points)
  return { points: written ? letterPoints(row) : null, written }
}
