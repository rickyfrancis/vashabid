import { areaLevel, schreibenPoints } from '@/features/exam/scoring'
import { criteria, gradeOf, type StoredVerdict } from '../grade'
import { csvField, csvText as text } from './csv'
import type { StoredPersonPoints } from './points'

/** A handed-in letter with a person's points and the AI's verdict, as the export reads it. */
export interface RatingRow {
  gradingVersion: null | string
  id: number
  importKey: null | string
  mode: string
  model: null | string
  personPoints: StoredPersonPoints
  situation: string
  taskPoints: string[]
  text: string
  verdict: StoredVerdict
  version: number
}

export const RATINGS_HEAD = [
  'letter', 'task', 'version', 'mode', 'rated_by',
  ...criteria.flatMap((criterion) => [`person_${criterion}`, `ai_${criterion}`, `difference_${criterion}`, `note_${criterion}`]),
  'person_points', 'ai_points', 'difference', 'person_level', 'ai_level', 'grading_version', 'model', 'situation', 'task_points', 'text',
]

/**
 * The letters a person gave points beside the AI's grade, criterion by criterion (#157). Only letters the AI graded
 * (review 1): a too-short letter's 0 is our own rule, and would make the AI look harsh. Text someone wrote is guarded
 * against a spreadsheet's formulas; `pnpm exam:calibrate` takes the guard off again.
 */
export function ratingsCsvOf(rows: RatingRow[]): string {
  const lines = rows.flatMap((row) => {
    const grade = gradeOf(row.verdict)
    if (grade.zero === 'too-short') return []
    const person = row.personPoints
    const points = schreibenPoints(person.points)
    const aiOf = (criterion: (typeof criteria)[number]) => grade.criteria.find((judged) => judged.criterion === criterion)?.points ?? 0
    return [
      [
        row.id, row.importKey, row.version, row.mode, person.role,
        ...criteria.flatMap((criterion) => [person.points[criterion], aiOf(criterion), person.points[criterion] - aiOf(criterion), text(person.notes[criterion])]),
        points, grade.points, points - grade.points, areaLevel('schreiben', points), areaLevel('schreiben', grade.points),
        row.gradingVersion, row.model, text(row.situation), text(row.taskPoints.join(' | ')), text(row.text),
      ],
    ]
  })
  return [RATINGS_HEAD, ...lines].map((line) => line.map(csvField).join(',')).join('\r\n') + '\r\n'
}
