import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_exam_submissions_mode" AS ENUM('practice', 'exam');
  CREATE TYPE "public"."enum_exam_submissions_state" AS ENUM('draft', 'waiting', 'running', 'done', 'failed');
  CREATE TABLE "exam_submissions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"task_id" integer,
  	"round" numeric NOT NULL,
  	"version" numeric NOT NULL,
  	"mode" "enum_exam_submissions_mode" NOT NULL,
  	"state" "enum_exam_submissions_state" NOT NULL,
  	"plan" jsonb,
  	"text" varchar,
  	"handed_in_at" timestamp(3) with time zone,
  	"verdict" jsonb,
  	"failure" varchar,
  	"provider" varchar,
  	"model" varchar,
  	"grading_version" varchar,
  	"revision" varchar,
  	"lease" varchar,
  	"claimed_at" timestamp(3) with time zone,
  	"lease_until" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_submissions_id" integer;
  ALTER TABLE "exam_submissions" ADD CONSTRAINT "exam_submissions_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_submissions" ADD CONSTRAINT "exam_submissions_task_id_exam_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."exam_tasks"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "exam_submissions_learner_idx" ON "exam_submissions" USING btree ("learner_id");
  CREATE INDEX "exam_submissions_task_idx" ON "exam_submissions" USING btree ("task_id");
  CREATE INDEX "exam_submissions_state_idx" ON "exam_submissions" USING btree ("state");
  CREATE INDEX "exam_submissions_updated_at_idx" ON "exam_submissions" USING btree ("updated_at");
  CREATE INDEX "exam_submissions_created_at_idx" ON "exam_submissions" USING btree ("created_at");
  CREATE UNIQUE INDEX "learner_task_round_version_idx" ON "exam_submissions" USING btree ("learner_id","task_id","round","version");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_submissions_fk" FOREIGN KEY ("exam_submissions_id") REFERENCES "public"."exam_submissions"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_exam_submissions_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_submissions_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // The site without letters knows no such entry of a day's plan.
  await db.execute(sql`UPDATE "exam_profiles" SET "shown" = "shown" - 'writing', "ticked" = "ticked" - 'writing';`)
  // The constraint first: dropping the table takes it along, and dropping it then fails.
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exam_submissions_fk";
  DROP INDEX "payload_locked_documents_rels_exam_submissions_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_submissions_id";
  ALTER TABLE "exam_submissions" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "exam_submissions" CASCADE;
  DROP TYPE "public"."enum_exam_submissions_mode";
  DROP TYPE "public"."enum_exam_submissions_state";`)
}
