import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "exam_audio_sentences" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"place" numeric NOT NULL,
  	"text" varchar NOT NULL,
  	"file" varchar NOT NULL,
  	"seconds" numeric NOT NULL
  );
  
  CREATE TABLE "exam_audio" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"task_id" integer,
  	"transcript" varchar NOT NULL,
  	"recording_file" varchar NOT NULL,
  	"recording_seconds" numeric NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "exam_dictations" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"task_id" integer NOT NULL,
  	"sentence" numeric NOT NULL,
  	"sentence_hash" varchar NOT NULL,
  	"given" varchar,
  	"is_right" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "exam_attempts" ADD COLUMN "played_at" timestamp(3) with time zone;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_audio_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_dictations_id" integer;
  ALTER TABLE "exam_audio_sentences" ADD CONSTRAINT "exam_audio_sentences_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."exam_audio"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "exam_audio" ADD CONSTRAINT "exam_audio_task_id_exam_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."exam_tasks"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_dictations" ADD CONSTRAINT "exam_dictations_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_dictations" ADD CONSTRAINT "exam_dictations_task_id_exam_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."exam_tasks"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "exam_audio_sentences_order_idx" ON "exam_audio_sentences" USING btree ("_order");
  CREATE INDEX "exam_audio_sentences_parent_id_idx" ON "exam_audio_sentences" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "exam_audio_task_idx" ON "exam_audio" USING btree ("task_id");
  CREATE INDEX "exam_audio_updated_at_idx" ON "exam_audio" USING btree ("updated_at");
  CREATE INDEX "exam_audio_created_at_idx" ON "exam_audio" USING btree ("created_at");
  CREATE INDEX "exam_dictations_learner_idx" ON "exam_dictations" USING btree ("learner_id");
  CREATE INDEX "exam_dictations_task_idx" ON "exam_dictations" USING btree ("task_id");
  CREATE INDEX "exam_dictations_updated_at_idx" ON "exam_dictations" USING btree ("updated_at");
  CREATE INDEX "exam_dictations_created_at_idx" ON "exam_dictations" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_audio_fk" FOREIGN KEY ("exam_audio_id") REFERENCES "public"."exam_audio"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_dictations_fk" FOREIGN KEY ("exam_dictations_id") REFERENCES "public"."exam_dictations"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_exam_audio_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_audio_id");
  CREATE INDEX "payload_locked_documents_rels_exam_dictations_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_dictations_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  -- The rows of #146 go first: dictations, the audio of listening tasks and their locks in the admin area. The
  -- recordings and clips stay in the private folder; the import brings them back.
  DELETE FROM "payload_locked_documents_rels" WHERE "exam_audio_id" IS NOT NULL OR "exam_dictations_id" IS NOT NULL;
  DELETE FROM "exam_dictations";
  DELETE FROM "exam_audio_sentences";
  DELETE FROM "exam_audio";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exam_audio_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exam_dictations_fk";
  DROP INDEX "payload_locked_documents_rels_exam_audio_id_idx";
  DROP INDEX "payload_locked_documents_rels_exam_dictations_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_audio_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_dictations_id";
  ALTER TABLE "exam_audio_sentences" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "exam_audio" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "exam_dictations" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "exam_audio_sentences" CASCADE;
  DROP TABLE "exam_audio" CASCADE;
  DROP TABLE "exam_dictations" CASCADE;
  ALTER TABLE "exam_attempts" DROP COLUMN "played_at";`)
}
