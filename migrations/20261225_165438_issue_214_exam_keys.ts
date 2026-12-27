import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'
import type { SQL } from '@payloadcms/db-postgres/drizzle'

/**
 * The exam's key on content and attempts (#214, ADR 0012). What is there is of DTZ B1 by the new columns' default; the
 * catalogue of "Leben in Deutschland" and its tests are of the exam `lid`. A test written by the app from before the exams
 * gets `lid` too, by a trigger. The way down deletes nothing: the key of a document of another exam than its table's usual
 * one gets that exam before it (`lid:form-1`), and the way up takes the exam from there again (#218).
 *
 * All of its SQL is here, so that no later change of the app changes what it does. The exam keys are the two of its time.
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
async function dropLidAttemptsTrigger(db: Database): Promise<void> {
  await db.execute(sql`DROP TRIGGER IF EXISTS "exam_attempts_lid_exam" ON "exam_attempts"`)
  await db.execute(sql`DROP FUNCTION IF EXISTS "exam_attempts_lid_exam"()`)
}

/** The tables whose import keys are unique within an exam: the exam whose keys stay as they are, and the other. */
const keyedTables = [
  { name: 'exam_tasks', keeper: 'dtz-b1', other: 'lid' },
  { name: 'exam_forms', keeper: 'dtz-b1', other: 'lid' },
  { name: 'exam_phrases', keeper: 'dtz-b1', other: 'lid' },
  { name: 'exam_study_letters', keeper: 'dtz-b1', other: 'lid' },
  { name: 'exam_strategy_pages', keeper: 'dtz-b1', other: 'lid' },
  { name: 'exam_list_entries', keeper: 'dtz-b1', other: 'lid' },
  { name: 'lid_questions', keeper: 'lid', other: 'dtz-b1' },
] as const

/**
 * The way down, before the old unique indexes come back: a document of the other exam gets its key with its exam before
 * it (`lid:form-1`), its versions and its import conflicts too. So two exams that hold one key can, and the way up knows
 * which exam each was of. Nothing is deleted: attempts, cards and letters point at these documents.
 */
export async function releaseSharedImportKeys(db: Database): Promise<void> {
  for (const { name, keeper } of keyedTables) {
    const table = sql.identifier(name)
    await db.execute(sql`
      WITH "renamed" AS (
        SELECT "id", "exam"::text || ':' AS "prefix" FROM ${table} WHERE "exam"::text <> ${keeper} AND "import_key" IS NOT NULL
      ), "versions" AS (
        UPDATE ${sql.identifier(`_${name}_v`)} AS v SET "version_import_key" = r."prefix" || v."version_import_key"
        FROM "renamed" AS r WHERE v."parent_id" = r."id" AND v."version_import_key" IS NOT NULL
      ), "conflicts" AS (
        UPDATE "import_conflicts" AS c SET "import_key" = r."prefix" || c."import_key"
        FROM "import_conflicts_rels" AS l, "renamed" AS r WHERE l."parent_id" = c."id" AND l.${sql.identifier(`${name}_id`)} = r."id"
      )
      UPDATE ${table} AS t SET "import_key" = r."prefix" || t."import_key" FROM "renamed" AS r WHERE t."id" = r."id"
    `)
  }
}

/**
 * The way up after a way down: a key that begins with the other exam and a colon gives its document that exam again, and
 * loses the beginning. No import writes such a key, so on a database that never went down this changes nothing. Attempts,
 * audio and dictations get the exam of their task or form again. A document without a key carries no exam: it stays with
 * the column's default.
 */
async function restoreExams(db: Database): Promise<void> {
  for (const { name, other } of keyedTables) {
    const table = sql.identifier(name)
    const prefix = `${other}:`
    const without = (column: SQL) => sql`CASE WHEN starts_with(${column}, ${prefix}) THEN substr(${column}, ${prefix.length + 1}::int) ELSE ${column} END`
    await db.execute(sql`
      WITH "restored" AS (
        UPDATE ${table} SET "exam" = ${other}::text::${sql.identifier(`enum_${name}_exam`)}, "import_key" = ${without(sql`"import_key"`)}
        WHERE starts_with("import_key", ${prefix}) RETURNING "id"
      ), "versions" AS (
        UPDATE ${sql.identifier(`_${name}_v`)} AS v
        SET "version_exam" = ${other}::text::${sql.identifier(`enum__${name}_v_version_exam`)}, "version_import_key" = ${without(sql`v."version_import_key"`)}
        FROM "restored" AS r WHERE v."parent_id" = r."id"
      )
      UPDATE "import_conflicts" AS c SET "import_key" = ${without(sql`c."import_key"`)}
      FROM "import_conflicts_rels" AS l, "restored" AS r WHERE l."parent_id" = c."id" AND l.${sql.identifier(`${name}_id`)} = r."id"
    `)
  }
  const follow = (name: string, parent: string, column: string) => db.execute(sql`
    UPDATE ${sql.identifier(name)} AS c SET "exam" = p."exam"::text::${sql.identifier(`enum_${name}_exam`)}
    FROM ${sql.identifier(parent)} AS p WHERE c.${sql.identifier(column)} = p."id" AND p."exam"::text <> c."exam"::text
  `)
  await follow('exam_attempts', 'exam_tasks', 'task_id')
  await follow('exam_attempts', 'exam_forms', 'form_id')
  await follow('exam_audio', 'exam_tasks', 'task_id')
  await follow('exam_dictations', 'exam_tasks', 'task_id')
}

export async function up({ db }: MigrateUpArgs): Promise<void> {
  // This changes tables that learners read. Better to fail than to wait, with every later reader waiting behind: the
  // migration is one transaction, so a timeout leaves the database as it was, and `pnpm migrate` can be run again.
  await db.execute(sql`SET LOCAL lock_timeout = '5s'`)
  await db.execute(sql`
   CREATE TYPE "public"."enum_exam_attempts_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum_exam_tasks_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum__exam_tasks_v_version_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum_exam_forms_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum__exam_forms_v_version_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum_exam_audio_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum_exam_dictations_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum_exam_phrases_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum__exam_phrases_v_version_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum_exam_study_letters_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum__exam_study_letters_v_version_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum_exam_strategy_pages_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum__exam_strategy_pages_v_version_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum_exam_list_entries_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum__exam_list_entries_v_version_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum_lid_questions_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum__lid_questions_v_version_exam" AS ENUM('dtz-b1', 'lid');
  DROP INDEX "exam_tasks_import_key_idx";
  DROP INDEX "exam_forms_import_key_idx";
  DROP INDEX "exam_phrases_import_key_idx";
  DROP INDEX "exam_study_letters_import_key_idx";
  DROP INDEX "exam_strategy_pages_import_key_idx";
  DROP INDEX "exam_list_entries_import_key_idx";
  DROP INDEX "lid_questions_import_key_idx";
  ALTER TABLE "exam_attempts" ADD COLUMN "exam" "enum_exam_attempts_exam" DEFAULT 'dtz-b1' NOT NULL;
  ALTER TABLE "exam_tasks" ADD COLUMN "exam" "enum_exam_tasks_exam" DEFAULT 'dtz-b1';
  ALTER TABLE "_exam_tasks_v" ADD COLUMN "version_exam" "enum__exam_tasks_v_version_exam" DEFAULT 'dtz-b1';
  ALTER TABLE "exam_forms" ADD COLUMN "exam" "enum_exam_forms_exam" DEFAULT 'dtz-b1';
  ALTER TABLE "_exam_forms_v" ADD COLUMN "version_exam" "enum__exam_forms_v_version_exam" DEFAULT 'dtz-b1';
  ALTER TABLE "exam_audio" ADD COLUMN "exam" "enum_exam_audio_exam" DEFAULT 'dtz-b1' NOT NULL;
  ALTER TABLE "exam_dictations" ADD COLUMN "exam" "enum_exam_dictations_exam" DEFAULT 'dtz-b1' NOT NULL;
  ALTER TABLE "exam_phrases" ADD COLUMN "exam" "enum_exam_phrases_exam" DEFAULT 'dtz-b1';
  ALTER TABLE "_exam_phrases_v" ADD COLUMN "version_exam" "enum__exam_phrases_v_version_exam" DEFAULT 'dtz-b1';
  ALTER TABLE "exam_study_letters" ADD COLUMN "exam" "enum_exam_study_letters_exam" DEFAULT 'dtz-b1';
  ALTER TABLE "_exam_study_letters_v" ADD COLUMN "version_exam" "enum__exam_study_letters_v_version_exam" DEFAULT 'dtz-b1';
  ALTER TABLE "exam_strategy_pages" ADD COLUMN "exam" "enum_exam_strategy_pages_exam" DEFAULT 'dtz-b1';
  ALTER TABLE "_exam_strategy_pages_v" ADD COLUMN "version_exam" "enum__exam_strategy_pages_v_version_exam" DEFAULT 'dtz-b1';
  ALTER TABLE "exam_list_entries" ADD COLUMN "exam" "enum_exam_list_entries_exam" DEFAULT 'dtz-b1';
  ALTER TABLE "_exam_list_entries_v" ADD COLUMN "version_exam" "enum__exam_list_entries_v_version_exam" DEFAULT 'dtz-b1';
  ALTER TABLE "lid_questions" ADD COLUMN "exam" "enum_lid_questions_exam" DEFAULT 'lid';
  ALTER TABLE "_lid_questions_v" ADD COLUMN "version_exam" "enum__lid_questions_v_version_exam" DEFAULT 'lid';
  CREATE INDEX "exam_attempts_exam_idx" ON "exam_attempts" USING btree ("exam");
  CREATE INDEX "exam_tasks_exam_idx" ON "exam_tasks" USING btree ("exam");
  CREATE UNIQUE INDEX "exam_importKey_idx" ON "exam_tasks" USING btree ("exam","import_key");
  CREATE INDEX "_exam_tasks_v_version_version_exam_idx" ON "_exam_tasks_v" USING btree ("version_exam");
  CREATE INDEX "version_exam_version_importKey_idx" ON "_exam_tasks_v" USING btree ("version_exam","version_import_key");
  CREATE INDEX "exam_forms_exam_idx" ON "exam_forms" USING btree ("exam");
  CREATE UNIQUE INDEX "exam_importKey_1_idx" ON "exam_forms" USING btree ("exam","import_key");
  CREATE INDEX "_exam_forms_v_version_version_exam_idx" ON "_exam_forms_v" USING btree ("version_exam");
  CREATE INDEX "version_exam_version_importKey_1_idx" ON "_exam_forms_v" USING btree ("version_exam","version_import_key");
  CREATE INDEX "exam_audio_exam_idx" ON "exam_audio" USING btree ("exam");
  CREATE INDEX "exam_dictations_exam_idx" ON "exam_dictations" USING btree ("exam");
  CREATE INDEX "exam_phrases_exam_idx" ON "exam_phrases" USING btree ("exam");
  CREATE UNIQUE INDEX "exam_importKey_2_idx" ON "exam_phrases" USING btree ("exam","import_key");
  CREATE INDEX "_exam_phrases_v_version_version_exam_idx" ON "_exam_phrases_v" USING btree ("version_exam");
  CREATE INDEX "version_exam_version_importKey_2_idx" ON "_exam_phrases_v" USING btree ("version_exam","version_import_key");
  CREATE INDEX "exam_study_letters_exam_idx" ON "exam_study_letters" USING btree ("exam");
  CREATE UNIQUE INDEX "exam_importKey_3_idx" ON "exam_study_letters" USING btree ("exam","import_key");
  CREATE INDEX "_exam_study_letters_v_version_version_exam_idx" ON "_exam_study_letters_v" USING btree ("version_exam");
  CREATE INDEX "version_exam_version_importKey_3_idx" ON "_exam_study_letters_v" USING btree ("version_exam","version_import_key");
  CREATE INDEX "exam_strategy_pages_exam_idx" ON "exam_strategy_pages" USING btree ("exam");
  CREATE UNIQUE INDEX "exam_importKey_4_idx" ON "exam_strategy_pages" USING btree ("exam","import_key");
  CREATE INDEX "_exam_strategy_pages_v_version_version_exam_idx" ON "_exam_strategy_pages_v" USING btree ("version_exam");
  CREATE INDEX "version_exam_version_importKey_4_idx" ON "_exam_strategy_pages_v" USING btree ("version_exam","version_import_key");
  CREATE INDEX "exam_list_entries_exam_idx" ON "exam_list_entries" USING btree ("exam");
  CREATE UNIQUE INDEX "exam_importKey_5_idx" ON "exam_list_entries" USING btree ("exam","import_key");
  CREATE INDEX "_exam_list_entries_v_version_version_exam_idx" ON "_exam_list_entries_v" USING btree ("version_exam");
  CREATE INDEX "version_exam_version_importKey_5_idx" ON "_exam_list_entries_v" USING btree ("version_exam","version_import_key");
  CREATE INDEX "lid_questions_exam_idx" ON "lid_questions" USING btree ("exam");
  CREATE UNIQUE INDEX "exam_importKey_6_idx" ON "lid_questions" USING btree ("exam","import_key");
  CREATE INDEX "_lid_questions_v_version_version_exam_idx" ON "_lid_questions_v" USING btree ("version_exam");
  CREATE INDEX "version_exam_version_importKey_6_idx" ON "_lid_questions_v" USING btree ("version_exam","version_import_key");
  CREATE INDEX "exam_tasks_import_key_idx" ON "exam_tasks" USING btree ("import_key");
  CREATE INDEX "exam_forms_import_key_idx" ON "exam_forms" USING btree ("import_key");
  CREATE INDEX "exam_phrases_import_key_idx" ON "exam_phrases" USING btree ("import_key");
  CREATE INDEX "exam_study_letters_import_key_idx" ON "exam_study_letters" USING btree ("import_key");
  CREATE INDEX "exam_strategy_pages_import_key_idx" ON "exam_strategy_pages" USING btree ("import_key");
  CREATE INDEX "exam_list_entries_import_key_idx" ON "exam_list_entries" USING btree ("import_key");
  CREATE INDEX "lid_questions_import_key_idx" ON "lid_questions" USING btree ("import_key");`)
  // The columns' default has done this already; said here so that it does not hang on the default.
  await db.execute(sql`UPDATE "lid_questions" SET "exam" = 'lid'`)
  await db.execute(sql`UPDATE "_lid_questions_v" SET "version_exam" = 'lid'`)
  await setLidAttemptsExam(db)
  await restoreExams(db)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await dropLidAttemptsTrigger(db)
  // While the exams are still known: the old indexes take each import key once.
  await releaseSharedImportKeys(db)
  await db.execute(sql`
   DROP INDEX "exam_attempts_exam_idx";
  DROP INDEX "exam_tasks_exam_idx";
  DROP INDEX "exam_importKey_idx";
  DROP INDEX "_exam_tasks_v_version_version_exam_idx";
  DROP INDEX "version_exam_version_importKey_idx";
  DROP INDEX "exam_forms_exam_idx";
  DROP INDEX "exam_importKey_1_idx";
  DROP INDEX "_exam_forms_v_version_version_exam_idx";
  DROP INDEX "version_exam_version_importKey_1_idx";
  DROP INDEX "exam_audio_exam_idx";
  DROP INDEX "exam_dictations_exam_idx";
  DROP INDEX "exam_phrases_exam_idx";
  DROP INDEX "exam_importKey_2_idx";
  DROP INDEX "_exam_phrases_v_version_version_exam_idx";
  DROP INDEX "version_exam_version_importKey_2_idx";
  DROP INDEX "exam_study_letters_exam_idx";
  DROP INDEX "exam_importKey_3_idx";
  DROP INDEX "_exam_study_letters_v_version_version_exam_idx";
  DROP INDEX "version_exam_version_importKey_3_idx";
  DROP INDEX "exam_strategy_pages_exam_idx";
  DROP INDEX "exam_importKey_4_idx";
  DROP INDEX "_exam_strategy_pages_v_version_version_exam_idx";
  DROP INDEX "version_exam_version_importKey_4_idx";
  DROP INDEX "exam_list_entries_exam_idx";
  DROP INDEX "exam_importKey_5_idx";
  DROP INDEX "_exam_list_entries_v_version_version_exam_idx";
  DROP INDEX "version_exam_version_importKey_5_idx";
  DROP INDEX "lid_questions_exam_idx";
  DROP INDEX "exam_importKey_6_idx";
  DROP INDEX "_lid_questions_v_version_version_exam_idx";
  DROP INDEX "version_exam_version_importKey_6_idx";
  DROP INDEX "exam_tasks_import_key_idx";
  DROP INDEX "exam_forms_import_key_idx";
  DROP INDEX "exam_phrases_import_key_idx";
  DROP INDEX "exam_study_letters_import_key_idx";
  DROP INDEX "exam_strategy_pages_import_key_idx";
  DROP INDEX "exam_list_entries_import_key_idx";
  DROP INDEX "lid_questions_import_key_idx";
  CREATE UNIQUE INDEX "exam_tasks_import_key_idx" ON "exam_tasks" USING btree ("import_key");
  CREATE UNIQUE INDEX "exam_forms_import_key_idx" ON "exam_forms" USING btree ("import_key");
  CREATE UNIQUE INDEX "exam_phrases_import_key_idx" ON "exam_phrases" USING btree ("import_key");
  CREATE UNIQUE INDEX "exam_study_letters_import_key_idx" ON "exam_study_letters" USING btree ("import_key");
  CREATE UNIQUE INDEX "exam_strategy_pages_import_key_idx" ON "exam_strategy_pages" USING btree ("import_key");
  CREATE UNIQUE INDEX "exam_list_entries_import_key_idx" ON "exam_list_entries" USING btree ("import_key");
  CREATE UNIQUE INDEX "lid_questions_import_key_idx" ON "lid_questions" USING btree ("import_key");
  ALTER TABLE "exam_attempts" DROP COLUMN "exam";
  ALTER TABLE "exam_tasks" DROP COLUMN "exam";
  ALTER TABLE "_exam_tasks_v" DROP COLUMN "version_exam";
  ALTER TABLE "exam_forms" DROP COLUMN "exam";
  ALTER TABLE "_exam_forms_v" DROP COLUMN "version_exam";
  ALTER TABLE "exam_audio" DROP COLUMN "exam";
  ALTER TABLE "exam_dictations" DROP COLUMN "exam";
  ALTER TABLE "exam_phrases" DROP COLUMN "exam";
  ALTER TABLE "_exam_phrases_v" DROP COLUMN "version_exam";
  ALTER TABLE "exam_study_letters" DROP COLUMN "exam";
  ALTER TABLE "_exam_study_letters_v" DROP COLUMN "version_exam";
  ALTER TABLE "exam_strategy_pages" DROP COLUMN "exam";
  ALTER TABLE "_exam_strategy_pages_v" DROP COLUMN "version_exam";
  ALTER TABLE "exam_list_entries" DROP COLUMN "exam";
  ALTER TABLE "_exam_list_entries_v" DROP COLUMN "version_exam";
  ALTER TABLE "lid_questions" DROP COLUMN "exam";
  ALTER TABLE "_lid_questions_v" DROP COLUMN "version_exam";
  DROP TYPE "public"."enum_exam_attempts_exam";
  DROP TYPE "public"."enum_exam_tasks_exam";
  DROP TYPE "public"."enum__exam_tasks_v_version_exam";
  DROP TYPE "public"."enum_exam_forms_exam";
  DROP TYPE "public"."enum__exam_forms_v_version_exam";
  DROP TYPE "public"."enum_exam_audio_exam";
  DROP TYPE "public"."enum_exam_dictations_exam";
  DROP TYPE "public"."enum_exam_phrases_exam";
  DROP TYPE "public"."enum__exam_phrases_v_version_exam";
  DROP TYPE "public"."enum_exam_study_letters_exam";
  DROP TYPE "public"."enum__exam_study_letters_v_version_exam";
  DROP TYPE "public"."enum_exam_strategy_pages_exam";
  DROP TYPE "public"."enum__exam_strategy_pages_v_version_exam";
  DROP TYPE "public"."enum_exam_list_entries_exam";
  DROP TYPE "public"."enum__exam_list_entries_v_version_exam";
  DROP TYPE "public"."enum_lid_questions_exam";
  DROP TYPE "public"."enum__lid_questions_v_version_exam";`)
}
