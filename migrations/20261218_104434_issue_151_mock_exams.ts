import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_exam_attempts_section" AS ENUM('hoeren', 'lesen', 'schreiben');
  ALTER TYPE "public"."enum_exam_attempts_kind" ADD VALUE 'mock' BEFORE 'lid';
  ALTER TABLE "exam_attempts" ADD COLUMN "form_id" integer;
  ALTER TABLE "exam_attempts" ADD COLUMN "section" "enum_exam_attempts_section";
  ALTER TABLE "exam_attempts" ADD COLUMN "section_started_at" timestamp(3) with time zone;
  ALTER TABLE "exam_attempts" ADD COLUMN "form_tasks" jsonb;
  ALTER TABLE "exam_attempts" ADD COLUMN "on_paper" boolean DEFAULT false;
  ALTER TABLE "exam_attempts" ADD COLUMN "played" jsonb;
  ALTER TABLE "exam_submissions" ADD COLUMN "mock_id" integer;
  ALTER TABLE "exam_speaking_answers" ADD COLUMN "mock_id" integer;
  ALTER TABLE "exam_attempts" ADD CONSTRAINT "exam_attempts_form_id_exam_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."exam_forms"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_submissions" ADD CONSTRAINT "exam_submissions_mock_id_exam_attempts_id_fk" FOREIGN KEY ("mock_id") REFERENCES "public"."exam_attempts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_speaking_answers" ADD CONSTRAINT "exam_speaking_answers_mock_id_exam_attempts_id_fk" FOREIGN KEY ("mock_id") REFERENCES "public"."exam_attempts"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "exam_attempts_form_idx" ON "exam_attempts" USING btree ("form_id");
  CREATE INDEX "exam_submissions_mock_idx" ON "exam_submissions" USING btree ("mock_id");
  CREATE INDEX "exam_speaking_answers_mock_idx" ON "exam_speaking_answers" USING btree ("mock_id");`)
}

/**
 * Rolling back deletes the rows of recordings made in mock exams. Their sound files are left for the clean-up of spoken
 * recordings (#149), which the server runs at its start and every hour: it removes every file that no row of
 * `exam_recordings` names any more.
 */
export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   -- What only a mock exam has goes with it: the site as it was has no such kind. Practice stays.
  DELETE FROM "exam_recordings" WHERE "answer_id" IN (SELECT "id" FROM "exam_speaking_answers" WHERE "mock_id" IS NOT NULL);
  DELETE FROM "exam_speaking_answers" WHERE "mock_id" IS NOT NULL;
  DELETE FROM "exam_submissions" WHERE "mock_id" IS NOT NULL;
  DELETE FROM "exam_attempts" WHERE "kind" = 'mock';
   ALTER TABLE "exam_attempts" DROP CONSTRAINT "exam_attempts_form_id_exam_forms_id_fk";
  
  ALTER TABLE "exam_submissions" DROP CONSTRAINT "exam_submissions_mock_id_exam_attempts_id_fk";
  
  ALTER TABLE "exam_speaking_answers" DROP CONSTRAINT "exam_speaking_answers_mock_id_exam_attempts_id_fk";
  
  ALTER TABLE "exam_attempts" ALTER COLUMN "kind" SET DATA TYPE text;
  DROP TYPE "public"."enum_exam_attempts_kind";
  CREATE TYPE "public"."enum_exam_attempts_kind" AS ENUM('speaking', 'paper', 'items', 'lid');
  ALTER TABLE "exam_attempts" ALTER COLUMN "kind" SET DATA TYPE "public"."enum_exam_attempts_kind" USING "kind"::"public"."enum_exam_attempts_kind";
  DROP INDEX "exam_attempts_form_idx";
  DROP INDEX "exam_submissions_mock_idx";
  DROP INDEX "exam_speaking_answers_mock_idx";
  ALTER TABLE "exam_attempts" DROP COLUMN "form_id";
  ALTER TABLE "exam_attempts" DROP COLUMN "section";
  ALTER TABLE "exam_attempts" DROP COLUMN "section_started_at";
  ALTER TABLE "exam_attempts" DROP COLUMN "form_tasks";
  ALTER TABLE "exam_attempts" DROP COLUMN "on_paper";
  ALTER TABLE "exam_attempts" DROP COLUMN "played";
  ALTER TABLE "exam_submissions" DROP COLUMN "mock_id";
  ALTER TABLE "exam_speaking_answers" DROP COLUMN "mock_id";
  DROP TYPE "public"."enum_exam_attempts_section";`)
}
