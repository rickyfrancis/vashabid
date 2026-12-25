import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'

/**
 * What the migration to several exams (#214, ADR 0012) runs besides the generated schema changes. Apart from the
 * migration, so that it is tested on the schema the collections give.
 */

/** The migration's connection, or Payload's own. */
interface Database {
  execute(query: SQL): Promise<unknown>
}

/**
 * A test "Leben in Deutschland" is of the exam `lid`, whoever writes it: the app from before the exams writes none, and
 * it serves while a deploy migrates, and again after a rollback of the code. The trigger sets it, then what is there
 * gets it too.
 */
export async function setLidAttemptsExam(db: Database): Promise<void> {
  await db.execute(sql`
    CREATE OR REPLACE FUNCTION "exam_attempts_lid_exam"() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW."kind" = 'lid' THEN NEW."exam" := 'lid'; END IF;
      RETURN NEW;
    END $$
  `)
  await db.execute(sql`DROP TRIGGER IF EXISTS "exam_attempts_lid_exam" ON "exam_attempts"`)
  await db.execute(sql`CREATE TRIGGER "exam_attempts_lid_exam" BEFORE INSERT OR UPDATE ON "exam_attempts" FOR EACH ROW EXECUTE FUNCTION "exam_attempts_lid_exam"()`)
  await db.execute(sql`UPDATE "exam_attempts" SET "exam" = 'lid' WHERE "kind" = 'lid' AND "exam" <> 'lid'`)
}

/** The way down: takes the trigger away, before the column goes. */
export async function dropLidAttemptsTrigger(db: Database): Promise<void> {
  await db.execute(sql`DROP TRIGGER IF EXISTS "exam_attempts_lid_exam" ON "exam_attempts"`)
  await db.execute(sql`DROP FUNCTION IF EXISTS "exam_attempts_lid_exam"()`)
}

/** The tables whose import keys are unique within an exam, with the exam whose document keeps a shared key. */
const keyedTables = [
  ['exam_tasks', 'dtz-b1'],
  ['exam_forms', 'dtz-b1'],
  ['exam_phrases', 'dtz-b1'],
  ['exam_study_letters', 'dtz-b1'],
  ['exam_strategy_pages', 'dtz-b1'],
  ['exam_list_entries', 'dtz-b1'],
  ['lid_questions', 'lid'],
] as const

/**
 * The way down, before the old unique indexes come back: of a key two exams hold, one document keeps it (LiD's among the
 * catalogue questions, DTZ B1's elsewhere) and the others get it with their exam before it (`lid:form-1`), their
 * versions too. Nothing is deleted: attempts, cards and letters point at these documents.
 */
export async function releaseSharedImportKeys(db: Database): Promise<void> {
  for (const [name, keeper] of keyedTables) {
    const table = sql.identifier(name)
    await db.execute(sql`
      WITH "renamed" AS (
        SELECT "id", "exam"::text || ':' AS "prefix" FROM (
          SELECT "id", "exam", row_number() OVER (PARTITION BY "import_key" ORDER BY "exam"::text <> ${keeper}, "exam"::text, "id") AS "place"
          FROM ${table} WHERE "import_key" IS NOT NULL
        ) AS "held" WHERE "place" > 1
      ), "versions" AS (
        UPDATE ${sql.identifier(`_${name}_v`)} AS v SET "version_import_key" = r."prefix" || v."version_import_key"
        FROM "renamed" AS r WHERE v."parent_id" = r."id" AND v."version_import_key" IS NOT NULL
      )
      UPDATE ${table} AS t SET "import_key" = r."prefix" || t."import_key" FROM "renamed" AS r WHERE t."id" = r."id"
    `)
  }
}
