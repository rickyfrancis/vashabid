import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_exam_speaking_answers_state" AS ENUM('draft', 'waiting', 'running', 'done', 'failed');
  CREATE TYPE "public"."enum_exam_recordings_kind" AS ENUM('step', 'again');
  CREATE TYPE "public"."enum_exam_recordings_type" AS ENUM('audio/mp4', 'audio/ogg', 'audio/webm');
  CREATE TYPE "public"."enum_exam_recordings_transcription" AS ENUM('waiting', 'running', 'done', 'failed');
  CREATE TABLE "exam_speaking_answers" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"task_id" integer NOT NULL,
  	"round" numeric NOT NULL,
  	"state" "enum_exam_speaking_answers_state" NOT NULL,
  	"handed_in_at" timestamp(3) with time zone,
  	"verdict" jsonb,
  	"failure" varchar,
  	"provider" varchar,
  	"model" varchar,
  	"grading_version" varchar,
  	"lease" varchar,
  	"claimed_at" timestamp(3) with time zone,
  	"lease_until" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "exam_recordings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"answer_id" integer NOT NULL,
  	"kind" "enum_exam_recordings_kind" NOT NULL,
  	"index" numeric NOT NULL,
  	"type" "enum_exam_recordings_type" NOT NULL,
  	"seconds" numeric NOT NULL,
  	"bytes" numeric NOT NULL,
  	"sent_at" timestamp(3) with time zone NOT NULL,
  	"transcription" "enum_exam_recordings_transcription" NOT NULL,
  	"failure" varchar,
  	"heard" jsonb,
  	"heard_text" varchar,
  	"text" varchar,
  	"confirmed_at" timestamp(3) with time zone,
  	"audio_gone_at" timestamp(3) with time zone,
  	"file" varchar,
  	"take" varchar,
  	"revision" varchar,
  	"lease" varchar,
  	"lease_until" timestamp(3) with time zone,
  	"tries" numeric DEFAULT 0,
  	"try_after" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "ai_usage" ADD COLUMN "work" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_speaking_answers_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_recordings_id" integer;
  ALTER TABLE "exam_speaking_answers" ADD CONSTRAINT "exam_speaking_answers_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_speaking_answers" ADD CONSTRAINT "exam_speaking_answers_task_id_exam_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."exam_tasks"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_recordings" ADD CONSTRAINT "exam_recordings_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_recordings" ADD CONSTRAINT "exam_recordings_answer_id_exam_speaking_answers_id_fk" FOREIGN KEY ("answer_id") REFERENCES "public"."exam_speaking_answers"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "exam_speaking_answers_learner_idx" ON "exam_speaking_answers" USING btree ("learner_id");
  CREATE INDEX "exam_speaking_answers_task_idx" ON "exam_speaking_answers" USING btree ("task_id");
  CREATE INDEX "exam_speaking_answers_state_idx" ON "exam_speaking_answers" USING btree ("state");
  CREATE INDEX "exam_speaking_answers_updated_at_idx" ON "exam_speaking_answers" USING btree ("updated_at");
  CREATE INDEX "exam_speaking_answers_created_at_idx" ON "exam_speaking_answers" USING btree ("created_at");
  CREATE UNIQUE INDEX "learner_task_round_idx" ON "exam_speaking_answers" USING btree ("learner_id","task_id","round");
  CREATE INDEX "exam_recordings_learner_idx" ON "exam_recordings" USING btree ("learner_id");
  CREATE INDEX "exam_recordings_answer_idx" ON "exam_recordings" USING btree ("answer_id");
  CREATE INDEX "exam_recordings_sent_at_idx" ON "exam_recordings" USING btree ("sent_at");
  CREATE INDEX "exam_recordings_transcription_idx" ON "exam_recordings" USING btree ("transcription");
  CREATE INDEX "exam_recordings_updated_at_idx" ON "exam_recordings" USING btree ("updated_at");
  CREATE INDEX "exam_recordings_created_at_idx" ON "exam_recordings" USING btree ("created_at");
  CREATE UNIQUE INDEX "answer_kind_index_idx" ON "exam_recordings" USING btree ("answer_id","kind","index");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_speaking_answers_fk" FOREIGN KEY ("exam_speaking_answers_id") REFERENCES "public"."exam_speaking_answers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_recordings_fk" FOREIGN KEY ("exam_recordings_id") REFERENCES "public"."exam_recordings"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "ai_usage_work_idx" ON "ai_usage" USING btree ("work");
  CREATE INDEX "payload_locked_documents_rels_exam_speaking_answers_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_speaking_answers_id");
  CREATE INDEX "payload_locked_documents_rels_exam_recordings_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_recordings_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  -- The rows of #149 go first: spoken answers, their recordings and their locks in the admin area, then the columns
  -- that point at them. Sound files left in MEDIA_DIR/speaking-recordings are deleted after 7 days by nobody: remove
  -- that folder by hand after going back.
  DELETE FROM "payload_locked_documents_rels" WHERE "exam_speaking_answers_id" IS NOT NULL OR "exam_recordings_id" IS NOT NULL;
  DELETE FROM "exam_recordings";
  DELETE FROM "exam_speaking_answers";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exam_speaking_answers_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exam_recordings_fk";
  DROP INDEX "payload_locked_documents_rels_exam_speaking_answers_id_idx";
  DROP INDEX "payload_locked_documents_rels_exam_recordings_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_speaking_answers_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_recordings_id";
  DROP INDEX "ai_usage_work_idx";
  ALTER TABLE "ai_usage" DROP COLUMN "work";
  ALTER TABLE "exam_recordings" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "exam_speaking_answers" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "exam_recordings" CASCADE;
  DROP TABLE "exam_speaking_answers" CASCADE;
  DROP TYPE "public"."enum_exam_speaking_answers_state";
  DROP TYPE "public"."enum_exam_recordings_kind";
  DROP TYPE "public"."enum_exam_recordings_type";
  DROP TYPE "public"."enum_exam_recordings_transcription";`)
}
