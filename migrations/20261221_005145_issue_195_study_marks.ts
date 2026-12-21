import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "exam_study_marks" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"letter_key" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_study_marks_id" integer;
  ALTER TABLE "exam_study_marks" ADD CONSTRAINT "exam_study_marks_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "exam_study_marks_learner_idx" ON "exam_study_marks" USING btree ("learner_id");
  CREATE INDEX "exam_study_marks_letter_key_idx" ON "exam_study_marks" USING btree ("letter_key");
  CREATE INDEX "exam_study_marks_updated_at_idx" ON "exam_study_marks" USING btree ("updated_at");
  CREATE INDEX "exam_study_marks_created_at_idx" ON "exam_study_marks" USING btree ("created_at");
  CREATE UNIQUE INDEX "learner_letterKey_idx" ON "exam_study_marks" USING btree ("learner_id","letter_key");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_study_marks_fk" FOREIGN KEY ("exam_study_marks_id") REFERENCES "public"."exam_study_marks"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_exam_study_marks_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_study_marks_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "exam_study_marks" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "exam_study_marks" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_exam_study_marks_fk";
  
  DROP INDEX "payload_locked_documents_rels_exam_study_marks_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_study_marks_id";`)
}
