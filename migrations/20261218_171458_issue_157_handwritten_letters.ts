import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_exam_handwritings_state" AS ENUM('draft', 'waiting', 'running', 'done', 'failed');
  CREATE TABLE "exam_handwritings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"letter_id" integer NOT NULL,
  	"task_id" integer NOT NULL,
  	"state" "enum_exam_handwritings_state" NOT NULL,
  	"verdict" jsonb,
  	"filled_in" boolean DEFAULT false,
  	"types_itself" boolean DEFAULT false,
  	"failure" varchar,
  	"photos_gone_at" timestamp(3) with time zone,
  	"provider" varchar,
  	"model" varchar,
  	"grading_version" varchar,
  	"lease" varchar,
  	"claimed_at" timestamp(3) with time zone,
  	"lease_until" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "exam_letter_photos" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"handwriting_id" integer NOT NULL,
  	"index" numeric NOT NULL,
  	"bytes" numeric NOT NULL,
  	"sent_at" timestamp(3) with time zone NOT NULL,
  	"file" varchar,
  	"take" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "exam_submissions" ADD COLUMN "person_points" jsonb;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_handwritings_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_letter_photos_id" integer;
  ALTER TABLE "exam_handwritings" ADD CONSTRAINT "exam_handwritings_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_handwritings" ADD CONSTRAINT "exam_handwritings_letter_id_exam_submissions_id_fk" FOREIGN KEY ("letter_id") REFERENCES "public"."exam_submissions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_handwritings" ADD CONSTRAINT "exam_handwritings_task_id_exam_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."exam_tasks"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_letter_photos" ADD CONSTRAINT "exam_letter_photos_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_letter_photos" ADD CONSTRAINT "exam_letter_photos_handwriting_id_exam_handwritings_id_fk" FOREIGN KEY ("handwriting_id") REFERENCES "public"."exam_handwritings"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "exam_handwritings_learner_idx" ON "exam_handwritings" USING btree ("learner_id");
  CREATE UNIQUE INDEX "exam_handwritings_letter_idx" ON "exam_handwritings" USING btree ("letter_id");
  CREATE INDEX "exam_handwritings_task_idx" ON "exam_handwritings" USING btree ("task_id");
  CREATE INDEX "exam_handwritings_state_idx" ON "exam_handwritings" USING btree ("state");
  CREATE INDEX "exam_handwritings_updated_at_idx" ON "exam_handwritings" USING btree ("updated_at");
  CREATE INDEX "exam_handwritings_created_at_idx" ON "exam_handwritings" USING btree ("created_at");
  CREATE INDEX "exam_letter_photos_learner_idx" ON "exam_letter_photos" USING btree ("learner_id");
  CREATE INDEX "exam_letter_photos_handwriting_idx" ON "exam_letter_photos" USING btree ("handwriting_id");
  CREATE INDEX "exam_letter_photos_sent_at_idx" ON "exam_letter_photos" USING btree ("sent_at");
  CREATE INDEX "exam_letter_photos_updated_at_idx" ON "exam_letter_photos" USING btree ("updated_at");
  CREATE INDEX "exam_letter_photos_created_at_idx" ON "exam_letter_photos" USING btree ("created_at");
  CREATE UNIQUE INDEX "handwriting_index_idx" ON "exam_letter_photos" USING btree ("handwriting_id","index");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_handwritings_fk" FOREIGN KEY ("exam_handwritings_id") REFERENCES "public"."exam_handwritings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_letter_photos_fk" FOREIGN KEY ("exam_letter_photos_id") REFERENCES "public"."exam_letter_photos"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_exam_handwritings_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_handwritings_id");
  CREATE INDEX "payload_locked_documents_rels_exam_letter_photos_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_letter_photos_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // Locks of the documents that go: the site as it was has no column for them. Then the columns, then the tables.
  await db.execute(sql`
  DELETE FROM "payload_locked_documents_rels" WHERE "exam_handwritings_id" IS NOT NULL OR "exam_letter_photos_id" IS NOT NULL;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exam_handwritings_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exam_letter_photos_fk";
  DROP INDEX "payload_locked_documents_rels_exam_handwritings_id_idx";
  DROP INDEX "payload_locked_documents_rels_exam_letter_photos_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_handwritings_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_letter_photos_id";
  ALTER TABLE "exam_submissions" DROP COLUMN "person_points";
  DROP TABLE "exam_letter_photos" CASCADE;
  DROP TABLE "exam_handwritings" CASCADE;
  DROP TYPE "public"."enum_exam_handwritings_state";`)
}
