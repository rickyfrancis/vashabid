import { sql } from '@payloadcms/db-postgres/drizzle'

/**
 * A pasted letter task goes with its sheet (#260). What the outside test keeps of it, for a repeat, becomes the task of
 * another sheet of that test, or nothing. Run while the sheet that goes is still there.
 */
export const forgetTaskOf = (sheet: number) => sql`
  UPDATE "exam_outside_tests" AS t SET "letter_tasks" = (
    SELECT a."sheet"->'letter'->'tasks' FROM "exam_attempts" a
    WHERE a."outside_test_id" = t."id" AND a."id" <> ${sheet} AND a."sheet"->'letter'->'tasks' IS NOT NULL
    ORDER BY a."id" DESC LIMIT 1
  )
  WHERE t."learner_id" IS NOT NULL
    AND t."id" = (SELECT "outside_test_id" FROM "exam_attempts" WHERE "id" = ${sheet} AND "sheet"->'letter' IS NOT NULL)
`
