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

/** The letter of a handed-in answer sheet, as far as counting goes (#260): an empty one is no try and has no points. */
export interface SheetLetter {
  points: null | number
  written: boolean
}

export function sheetLetterOf(row: Row): SheetLetter {
  const written = String(row.text ?? '').trim() !== ''
  return { points: written ? letterPoints(row) : null, written }
}
