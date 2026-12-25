import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

import { dropLidAttemptsTrigger, releaseSharedImportKeys, setLidAttemptsExam } from '../src/lib/payload/several-exams'

/**
 * The exam's key on content and attempts (#214, ADR 0012). What is there is of DTZ B1 by the new columns' default; the
 * catalogue of "Leben in Deutschland" and its tests are of the exam `lid`. A test written by the app from before the exams
 * gets `lid` too, by a trigger. The way down deletes nothing.
 */

export async function up({ db }: MigrateUpArgs): Promise<void> {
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
