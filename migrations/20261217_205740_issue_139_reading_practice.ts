import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_exam_attempts_part" AS ENUM('hoeren-1', 'hoeren-2', 'hoeren-3', 'hoeren-4', 'lesen-1', 'lesen-2', 'lesen-3', 'lesen-4', 'lesen-5', 'schreiben', 'sprechen-1', 'sprechen-2', 'sprechen-3');
  CREATE TYPE "public"."enum_exam_attempts_mode" AS ENUM('practice', 'exam');
  ALTER TYPE "public"."enum_exam_attempts_kind" ADD VALUE 'items';
  DROP INDEX "learner_task_day_idx";
  ALTER TABLE "exam_attempts" ADD COLUMN "part" "enum_exam_attempts_part";
  ALTER TABLE "exam_attempts" ADD COLUMN "mode" "enum_exam_attempts_mode";
  ALTER TABLE "exam_attempts" ADD COLUMN "attempt_number" numeric DEFAULT 1;
  ALTER TABLE "exam_attempts" ADD COLUMN "started_at" timestamp(3) with time zone;
  ALTER TABLE "exam_attempts" ADD COLUMN "deadline" timestamp(3) with time zone;
  ALTER TABLE "exam_attempts" ADD COLUMN "finished_at" timestamp(3) with time zone;
  ALTER TABLE "exam_attempts" ADD COLUMN "asked" jsonb;
  ALTER TABLE "exam_attempts" ADD COLUMN "answers" jsonb;
  ALTER TABLE "exam_attempts" ADD COLUMN "answered_at" jsonb;
  ALTER TABLE "exam_attempts" ADD COLUMN "results" jsonb;
  CREATE UNIQUE INDEX "learner_task_day_attemptNumber_idx" ON "exam_attempts" USING btree ("learner_id","task_id","day","attempt_number");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // Attempts with answers have no place in the schema before; the generated statements would fail on them.
  await db.execute(sql`DELETE FROM "exam_attempts" WHERE "kind" = 'items';`)
  // Nor does the site as it was know a reading task in the plan for the day.
  await db.execute(sql`UPDATE "exam_profiles" SET "shown" = "shown" - 'lesen', "ticked" = "ticked" - 'lesen';`)
  await db.execute(sql`
   ALTER TABLE "exam_attempts" ALTER COLUMN "kind" SET DATA TYPE text;
  DROP TYPE "public"."enum_exam_attempts_kind";
  CREATE TYPE "public"."enum_exam_attempts_kind" AS ENUM('speaking', 'paper');
  ALTER TABLE "exam_attempts" ALTER COLUMN "kind" SET DATA TYPE "public"."enum_exam_attempts_kind" USING "kind"::"public"."enum_exam_attempts_kind";
  DROP INDEX "learner_task_day_attemptNumber_idx";
  CREATE UNIQUE INDEX "learner_task_day_idx" ON "exam_attempts" USING btree ("learner_id","task_id","day");
  ALTER TABLE "exam_attempts" DROP COLUMN "part";
  ALTER TABLE "exam_attempts" DROP COLUMN "mode";
  ALTER TABLE "exam_attempts" DROP COLUMN "attempt_number";
  ALTER TABLE "exam_attempts" DROP COLUMN "started_at";
  ALTER TABLE "exam_attempts" DROP COLUMN "deadline";
  ALTER TABLE "exam_attempts" DROP COLUMN "finished_at";
  ALTER TABLE "exam_attempts" DROP COLUMN "asked";
  ALTER TABLE "exam_attempts" DROP COLUMN "answers";
  ALTER TABLE "exam_attempts" DROP COLUMN "answered_at";
  ALTER TABLE "exam_attempts" DROP COLUMN "results";
  DROP TYPE "public"."enum_exam_attempts_part";
  DROP TYPE "public"."enum_exam_attempts_mode";`)
}
