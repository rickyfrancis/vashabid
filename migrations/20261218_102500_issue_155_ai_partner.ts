import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_exam_speaking_answers_ending" AS ENUM('settled', 'time', 'turns', 'learner');
  CREATE TYPE "public"."enum_exam_conversation_turns_speaker" AS ENUM('partner', 'learner');
  CREATE TYPE "public"."enum_exam_conversation_turns_state" AS ENUM('waiting', 'running', 'done', 'failed');
  ALTER TYPE "public"."enum_exam_recordings_kind" ADD VALUE 'turn';
  CREATE TABLE "exam_conversation_turns" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"answer_id" integer NOT NULL,
  	"index" numeric NOT NULL,
  	"speaker" "enum_exam_conversation_turns_speaker" NOT NULL,
  	"state" "enum_exam_conversation_turns_state" NOT NULL,
  	"text" varchar,
  	"failure" varchar,
  	"spoken" boolean DEFAULT false,
  	"asked_again" numeric DEFAULT 0,
  	"take" varchar,
  	"lease" varchar,
  	"claimed_at" timestamp(3) with time zone,
  	"lease_until" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "exam_speaking_answers" ADD COLUMN "ended_at" timestamp(3) with time zone;
  ALTER TABLE "exam_speaking_answers" ADD COLUMN "ending" "enum_exam_speaking_answers_ending";
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_conversation_turns_id" integer;
  ALTER TABLE "exam_conversation_turns" ADD CONSTRAINT "exam_conversation_turns_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_conversation_turns" ADD CONSTRAINT "exam_conversation_turns_answer_id_exam_speaking_answers_id_fk" FOREIGN KEY ("answer_id") REFERENCES "public"."exam_speaking_answers"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "exam_conversation_turns_learner_idx" ON "exam_conversation_turns" USING btree ("learner_id");
  CREATE INDEX "exam_conversation_turns_answer_idx" ON "exam_conversation_turns" USING btree ("answer_id");
  CREATE INDEX "exam_conversation_turns_state_idx" ON "exam_conversation_turns" USING btree ("state");
  CREATE INDEX "exam_conversation_turns_updated_at_idx" ON "exam_conversation_turns" USING btree ("updated_at");
  CREATE INDEX "exam_conversation_turns_created_at_idx" ON "exam_conversation_turns" USING btree ("created_at");
  CREATE UNIQUE INDEX "answer_index_idx" ON "exam_conversation_turns" USING btree ("answer_id","index");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_conversation_turns_fk" FOREIGN KEY ("exam_conversation_turns_id") REFERENCES "public"."exam_conversation_turns"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_exam_conversation_turns_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_conversation_turns_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  -- The rows of #155 go first: the conversations with the AI partner (spoken answers of Sprechen Teil 3) with their
  -- turns, their recordings and their locks in the admin area, so that nothing is left that the old kinds of recording
  -- would refuse. Sound files of turns left in MEDIA_DIR/speaking-recordings: remove them by hand after going back.
  DELETE FROM "payload_locked_documents_rels" WHERE "exam_conversation_turns_id" IS NOT NULL;
  DELETE FROM "exam_conversation_turns";
  DELETE FROM "payload_locked_documents_rels" WHERE "exam_recordings_id" IN (
    SELECT "r"."id" FROM "exam_recordings" "r" JOIN "exam_speaking_answers" "a" ON "a"."id" = "r"."answer_id" JOIN "exam_tasks" "t" ON "t"."id" = "a"."task_id" WHERE "t"."part" = 'sprechen-3'
  ) OR "exam_recordings_id" IN (SELECT "id" FROM "exam_recordings" WHERE "kind" = 'turn');
  DELETE FROM "exam_recordings" WHERE "kind" = 'turn' OR "answer_id" IN (
    SELECT "a"."id" FROM "exam_speaking_answers" "a" JOIN "exam_tasks" "t" ON "t"."id" = "a"."task_id" WHERE "t"."part" = 'sprechen-3'
  );
  DELETE FROM "payload_locked_documents_rels" WHERE "exam_speaking_answers_id" IN (
    SELECT "a"."id" FROM "exam_speaking_answers" "a" JOIN "exam_tasks" "t" ON "t"."id" = "a"."task_id" WHERE "t"."part" = 'sprechen-3'
  );
  DELETE FROM "exam_speaking_answers" WHERE "task_id" IN (SELECT "id" FROM "exam_tasks" WHERE "part" = 'sprechen-3');
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exam_conversation_turns_fk";
  DROP INDEX "payload_locked_documents_rels_exam_conversation_turns_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_conversation_turns_id";
  ALTER TABLE "exam_conversation_turns" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "exam_conversation_turns" CASCADE;
  ALTER TABLE "exam_recordings" ALTER COLUMN "kind" SET DATA TYPE text;
  DROP TYPE "public"."enum_exam_recordings_kind";
  CREATE TYPE "public"."enum_exam_recordings_kind" AS ENUM('step', 'again');
  ALTER TABLE "exam_recordings" ALTER COLUMN "kind" SET DATA TYPE "public"."enum_exam_recordings_kind" USING "kind"::"public"."enum_exam_recordings_kind";
  ALTER TABLE "exam_speaking_answers" DROP COLUMN "ended_at";
  ALTER TABLE "exam_speaking_answers" DROP COLUMN "ending";
  DROP TYPE "public"."enum_exam_speaking_answers_ending";
  DROP TYPE "public"."enum_exam_conversation_turns_speaker";
  DROP TYPE "public"."enum_exam_conversation_turns_state";`)
}
