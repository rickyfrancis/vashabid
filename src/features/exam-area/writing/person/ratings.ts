import 'server-only'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { areaLevel, schreibenPoints } from '@/features/exam/scoring'
import { databaseOf } from '@/lib/ai/spending'
import { criteria, gradeOf, type StoredVerdict } from '../grade'
import { csvField, csvText as text } from './csv'
import type { StoredPersonPoints } from './points'

/**
 * The letters a person gave points (#157) beside the AI's grade, criterion by criterion, for calibrating the grades
 * (docs/exam-calibration.md). Nothing names the learner: no account, no name, no address. The newest first.
 */
export async function ratingsCsv(payload: Payload): Promise<string> {
  const rows = (await databaseOf(payload).execute(sql`
    SELECT s."id", s."version", s."mode", s."state", s."verdict", s."person_points", s."text", s."grading_version", s."model",
      t."import_key", t."situation",
      (SELECT string_agg(p."text", ' | ' ORDER BY p."_order") FROM "exam_tasks_points" p WHERE p."_parent_id" = t."id") AS "task_points"
    FROM "exam_submissions" s JOIN "exam_tasks" t ON t."id" = s."task_id"
    WHERE s."person_points" IS NOT NULL
    ORDER BY s."updated_at" DESC, s."id" DESC
  `)).rows as Record<string, unknown>[]

  const head = [
    'letter', 'task', 'version', 'mode', 'rated_by',
    ...criteria.flatMap((criterion) => [`person_${criterion}`, `ai_${criterion}`, `difference_${criterion}`, `note_${criterion}`]),
    'person_points', 'ai_points', 'difference', 'person_level', 'ai_level', 'grading_version', 'model', 'situation', 'task_points', 'text',
  ]
  const lines = rows.map((row) => {
    const person = row.person_points as StoredPersonPoints
    const grade = row.state === 'done' && row.verdict ? gradeOf(row.verdict as StoredVerdict) : null
    const points = schreibenPoints(person.points)
    const aiOf = (criterion: (typeof criteria)[number]) => grade?.criteria.find((judged) => judged.criterion === criterion)?.points ?? null
    return [
      row.id, row.import_key, row.version, row.mode, person.role,
      ...criteria.flatMap((criterion) => {
        const ai = aiOf(criterion)
        return [person.points[criterion], ai, ai === null ? null : person.points[criterion] - ai, text(person.notes[criterion])]
      }),
      points, grade?.points ?? null, grade ? points - grade.points : null, areaLevel('schreiben', points), grade ? areaLevel('schreiben', grade.points) : null,
      row.grading_version, row.model, text(row.situation), text(row.task_points), text(row.text),
    ]
  })
  return [head, ...lines].map((line) => line.map(csvField).join(',')).join('\r\n') + '\r\n'
}
