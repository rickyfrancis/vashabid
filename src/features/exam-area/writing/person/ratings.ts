import 'server-only'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { databaseOf } from '@/lib/ai/spending'
import type { StoredVerdict } from '../grade'
import type { StoredPersonPoints } from './points'
import { ratingsCsvOf } from './ratings-csv'

/**
 * The export for calibrating the grades (docs/exam-calibration.md): handed-in letters with a person's points and the
 * AI's grade. No learner field; the letter text may still hold names. Only letters of learners whose AI consent holds
 * now (review 1): the calibration sends them to the AI provider. The newest first.
 */
export async function ratingsCsv(payload: Payload): Promise<string> {
  const rows = (await databaseOf(payload).execute(sql`
    SELECT s."id", s."version", s."mode", s."verdict", s."person_points", s."text", s."grading_version", s."model",
      t."import_key", t."situation",
      COALESCE((SELECT json_agg(p."text" ORDER BY p."_order") FROM "exam_tasks_points" p WHERE p."_parent_id" = t."id"), '[]') AS "task_points"
    FROM "exam_submissions" s JOIN "exam_tasks" t ON t."id" = s."task_id"
    WHERE s."person_points" IS NOT NULL AND s."state" = 'done' AND s."verdict" IS NOT NULL
      AND EXISTS (SELECT 1 FROM "ai_consents" c WHERE c."learner_id" = s."learner_id" AND c."withdrawn_at" IS NULL)
    ORDER BY s."updated_at" DESC, s."id" DESC
  `)).rows as Record<string, unknown>[]
  return ratingsCsvOf(
    rows.map((row) => ({
      gradingVersion: (row.grading_version as null | string) ?? null,
      id: Number(row.id),
      importKey: (row.import_key as null | string) ?? null,
      mode: String(row.mode),
      model: (row.model as null | string) ?? null,
      personPoints: row.person_points as StoredPersonPoints,
      situation: String(row.situation ?? ''),
      taskPoints: row.task_points as string[],
      text: String(row.text ?? ''),
      verdict: row.verdict as StoredVerdict,
      version: Number(row.version),
    })),
  )
}
