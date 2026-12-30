import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * The letters learners write after a study letter and have checked by AI (#264). It only adds, so the app from before keeps
 * working while a deploy migrates. The way down drops them: the schema from before has no place for them.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  // It adds a column to a table that every save in the admin area reads: better to fail than to make others wait behind it.
  await db.execute(sql`SET LOCAL lock_timeout = '5s'`)
  await db.execute(sql`
   CREATE TYPE "public"."enum_exam_study_attempts_state" AS ENUM('waiting', 'running', 'done', 'failed');
  CREATE TABLE "exam_study_attempts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"letter_key" varchar NOT NULL,
  	"state" "enum_exam_study_attempts_state" NOT NULL,
  	"text" varchar NOT NULL,
  	"verdict" jsonb,
  	"failure" varchar,
  	"provider" varchar,
  	"model" varchar,
  	"grading_version" varchar,
  	"take" varchar NOT NULL,
  	"lease" varchar,
  	"claimed_at" timestamp(3) with time zone,
  	"lease_until" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_study_attempts_id" integer;
  ALTER TABLE "exam_study_attempts" ADD CONSTRAINT "exam_study_attempts_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "exam_study_attempts_learner_idx" ON "exam_study_attempts" USING btree ("learner_id");
  CREATE INDEX "exam_study_attempts_letter_key_idx" ON "exam_study_attempts" USING btree ("letter_key");
  CREATE INDEX "exam_study_attempts_state_idx" ON "exam_study_attempts" USING btree ("state");
  CREATE INDEX "exam_study_attempts_updated_at_idx" ON "exam_study_attempts" USING btree ("updated_at");
  CREATE INDEX "exam_study_attempts_created_at_idx" ON "exam_study_attempts" USING btree ("created_at");
  CREATE UNIQUE INDEX "learner_take_idx" ON "exam_study_attempts" USING btree ("learner_id","take");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_study_attempts_fk" FOREIGN KEY ("exam_study_attempts_id") REFERENCES "public"."exam_study_attempts"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_exam_study_attempts_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_study_attempts_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "exam_study_attempts" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "exam_study_attempts" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_exam_study_attempts_fk";
  
  DROP INDEX "payload_locked_documents_rels_exam_study_attempts_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_study_attempts_id";
  DROP TYPE "public"."enum_exam_study_attempts_state";`)
}
