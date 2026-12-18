import { areaLevel, schreibenPoints, type ExamLevel } from '@/features/exam/scoring'
import { criteria, type Criterion, type Grade } from '../grade'
import { MAX_NOTE_LENGTH, storable } from '../letter'

/** Who gave the points; never their name. */
export const raterRoles = ['teacher', 'examiner', 'other'] as const
export type RaterRole = (typeof raterRoles)[number]

/** A person's points for a letter, as they are stored: 0 to 5 for each official criterion. */
export interface StoredPersonPoints {
  enteredAt: string
  notes: Record<Criterion, string>
  points: Record<Criterion, number>
  role: RaterRole
}

/** A person's points beside the AI's grade, criterion by criterion. Without an AI grade there is nothing to compare. */
export interface PersonPointsView {
  /** The AI's total, or null. */
  ai: null | number
  criteria: { ai: null | number; criterion: Criterion; difference: null | number; note: string; points: number }[]
  level: ExamLevel
  points: number
  role: RaterRole
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const hasOnly = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).every((key) => keys.includes(key))

/** What the browser sent, if it is a person's points: every criterion 0 to 5, short notes, a known role, and nothing else. */
export function parsePersonPoints(value: unknown, now = new Date()): null | StoredPersonPoints {
  if (!isRecord(value) || !hasOnly(value, ['notes', 'points', 'role'])) return null
  const { notes, points, role } = value
  if (!isRecord(points) || !hasOnly(points, criteria) || !raterRoles.includes(role as RaterRole)) return null
  if (notes !== undefined && (!isRecord(notes) || !hasOnly(notes, criteria))) return null
  const parsed = { enteredAt: now.toISOString(), notes: {}, points: {}, role } as StoredPersonPoints
  for (const criterion of criteria) {
    const given = points[criterion]
    const note = (notes as Record<string, unknown> | undefined)?.[criterion] ?? ''
    if (!Number.isInteger(given) || (given as number) < 0 || (given as number) > 5) return null
    if (typeof note !== 'string' || note.length > MAX_NOTE_LENGTH) return null
    parsed.points[criterion] = given as number
    parsed.notes[criterion] = storable(note.trim())
  }
  return parsed
}

export function personPointsView({ notes, points, role }: StoredPersonPoints, grade: Grade | null): PersonPointsView {
  const total = schreibenPoints(points)
  return {
    ai: grade?.points ?? null,
    criteria: criteria.map((criterion) => {
      const ai = grade?.criteria.find((judged) => judged.criterion === criterion)?.points ?? null
      return { ai, criterion, difference: ai === null ? null : points[criterion] - ai, note: notes[criterion] ?? '', points: points[criterion] }
    }),
    level: areaLevel('schreiben', total),
    points: total,
    role,
  }
}
