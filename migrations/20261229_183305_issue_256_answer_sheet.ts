import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * The answer sheet for tests from outside the site (#255, #256), with what its later steps will use. It only adds, so the
 * app from before keeps working while a deploy migrates.
 *
 * A test with no learner is one an admin prepared for everybody. So a trigger takes a learner's tests away with their
 * account, also where code from before the sheets deletes it: the foreign key would only clear the learner.
 *
 * The way down drops the sheets and outside tests, which the schema from before cannot hold, and nothing else.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  // This changes tables that learners read. Better to fail than to wait, with every later reader waiting behind: the
  // migration is one transaction, so a timeout leaves the database as it was, and `pnpm migrate` can be run again.
  await db.execute(sql`SET LOCAL lock_timeout = '5s'`)
  await db.execute(sql`
   CREATE TYPE "public"."enum_exam_profiles_sheet_look" AS ENUM('teal', 'grey');
  CREATE TYPE "public"."enum_exam_outside_tests_exam" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum_exam_outside_tests_source" AS ENUM('youtube', 'link', 'book');
  ALTER TYPE "public"."enum_exam_attempts_kind" ADD VALUE 'sheet';
  CREATE TABLE "exam_outside_tests" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer,
  	"exam" "enum_exam_outside_tests_exam" DEFAULT 'dtz-b1' NOT NULL,
  	"name" varchar NOT NULL,
  	"source" "enum_exam_outside_tests_source" NOT NULL,
  	"address" varchar NOT NULL,
  	"video_id" varchar,
  	"same_as" varchar NOT NULL,
  	"parts" jsonb,
  	"answer_key" jsonb,
  	"letter_tasks" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "exam_profiles" ADD COLUMN "sheet_name" varchar;
  ALTER TABLE "exam_profiles" ADD COLUMN "sheet_first_name" varchar;
  ALTER TABLE "exam_profiles" ADD COLUMN "sheet_birth_date" timestamp(3) with time zone;
  ALTER TABLE "exam_profiles" ADD COLUMN "sheet_centre" varchar;
  ALTER TABLE "exam_profiles" ADD COLUMN "sheet_town" varchar;
  ALTER TABLE "exam_profiles" ADD COLUMN "sheet_look" "enum_exam_profiles_sheet_look";
  ALTER TABLE "exam_attempts" ADD COLUMN "outside_test_id" integer;
  ALTER TABLE "exam_attempts" ADD COLUMN "sheet" jsonb;
  ALTER TABLE "exam_submissions" ADD COLUMN "sheet_id" integer;
  ALTER TABLE "exam_submissions" ADD COLUMN "sheet_task" jsonb;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_outside_tests_id" integer;
  ALTER TABLE "exam_outside_tests" ADD CONSTRAINT "exam_outside_tests_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "exam_outside_tests_learner_idx" ON "exam_outside_tests" USING btree ("learner_id");
  CREATE INDEX "exam_outside_tests_exam_idx" ON "exam_outside_tests" USING btree ("exam");
  CREATE INDEX "exam_outside_tests_updated_at_idx" ON "exam_outside_tests" USING btree ("updated_at");
  CREATE INDEX "exam_outside_tests_created_at_idx" ON "exam_outside_tests" USING btree ("created_at");
  CREATE UNIQUE INDEX "learner_exam_sameAs_idx" ON "exam_outside_tests" USING btree ("learner_id","exam","same_as");
  ALTER TABLE "exam_attempts" ADD CONSTRAINT "exam_attempts_outside_test_id_exam_outside_tests_id_fk" FOREIGN KEY ("outside_test_id") REFERENCES "public"."exam_outside_tests"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_submissions" ADD CONSTRAINT "exam_submissions_sheet_id_exam_attempts_id_fk" FOREIGN KEY ("sheet_id") REFERENCES "public"."exam_attempts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_outside_tests_fk" FOREIGN KEY ("exam_outside_tests_id") REFERENCES "public"."exam_outside_tests"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "exam_attempts_outside_test_idx" ON "exam_attempts" USING btree ("outside_test_id");
  CREATE INDEX "exam_submissions_sheet_idx" ON "exam_submissions" USING btree ("sheet_id");
  CREATE INDEX "payload_locked_documents_rels_exam_outside_tests_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_outside_tests_id");`)
  await db.execute(sql`
    CREATE FUNCTION "users_take_outside_tests"() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      DELETE FROM "exam_outside_tests" WHERE "learner_id" = OLD."id";
      RETURN OLD;
    END $$
  `)
  await db.execute(sql`CREATE TRIGGER "users_take_outside_tests" BEFORE DELETE ON "users" FOR EACH ROW EXECUTE FUNCTION "users_take_outside_tests"()`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`SET LOCAL lock_timeout = '5s'`)
  await db.execute(sql`DROP TRIGGER "users_take_outside_tests" ON "users"`)
  await db.execute(sql`DROP FUNCTION "users_take_outside_tests"()`)
  // Before the kind goes from its enum.
  await db.execute(sql`DELETE FROM "exam_attempts" WHERE "kind" = 'sheet'`)
  await db.execute(sql`
  ALTER TABLE "exam_attempts" DROP CONSTRAINT "exam_attempts_outside_test_id_exam_outside_tests_id_fk";
  ALTER TABLE "exam_submissions" DROP CONSTRAINT "exam_submissions_sheet_id_exam_attempts_id_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exam_outside_tests_fk";
  DROP INDEX "exam_attempts_outside_test_idx";
  DROP INDEX "exam_submissions_sheet_idx";
  DROP INDEX "payload_locked_documents_rels_exam_outside_tests_id_idx";
  ALTER TABLE "exam_attempts" DROP COLUMN "outside_test_id";
  ALTER TABLE "exam_attempts" DROP COLUMN "sheet";
  DROP TABLE "exam_outside_tests";
  ALTER TABLE "exam_attempts" ALTER COLUMN "kind" SET DATA TYPE text;
  DROP TYPE "public"."enum_exam_attempts_kind";
  CREATE TYPE "public"."enum_exam_attempts_kind" AS ENUM('speaking', 'paper', 'items', 'mock', 'lid');
  ALTER TABLE "exam_attempts" ALTER COLUMN "kind" SET DATA TYPE "public"."enum_exam_attempts_kind" USING "kind"::"public"."enum_exam_attempts_kind";
  ALTER TABLE "exam_profiles" DROP COLUMN "sheet_name";
  ALTER TABLE "exam_profiles" DROP COLUMN "sheet_first_name";
  ALTER TABLE "exam_profiles" DROP COLUMN "sheet_birth_date";
  ALTER TABLE "exam_profiles" DROP COLUMN "sheet_centre";
  ALTER TABLE "exam_profiles" DROP COLUMN "sheet_town";
  ALTER TABLE "exam_profiles" DROP COLUMN "sheet_look";
  ALTER TABLE "exam_submissions" DROP COLUMN "sheet_id";
  ALTER TABLE "exam_submissions" DROP COLUMN "sheet_task";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_outside_tests_id";
  DROP TYPE "public"."enum_exam_profiles_sheet_look";
  DROP TYPE "public"."enum_exam_outside_tests_exam";
  DROP TYPE "public"."enum_exam_outside_tests_source";`)
}
