import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "read_marks" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"sentence_id" integer NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "read_marks_id" integer;
  ALTER TABLE "read_marks" ADD CONSTRAINT "read_marks_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "read_marks" ADD CONSTRAINT "read_marks_sentence_id_reading_pool_id_fk" FOREIGN KEY ("sentence_id") REFERENCES "public"."reading_pool"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "read_marks_learner_idx" ON "read_marks" USING btree ("learner_id");
  CREATE INDEX "read_marks_sentence_idx" ON "read_marks" USING btree ("sentence_id");
  CREATE INDEX "read_marks_updated_at_idx" ON "read_marks" USING btree ("updated_at");
  CREATE INDEX "read_marks_created_at_idx" ON "read_marks" USING btree ("created_at");
  CREATE UNIQUE INDEX "learner_sentence_idx" ON "read_marks" USING btree ("learner_id","sentence_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_read_marks_fk" FOREIGN KEY ("read_marks_id") REFERENCES "public"."read_marks"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_read_marks_id_idx" ON "payload_locked_documents_rels" USING btree ("read_marks_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_read_marks_fk";
  DROP INDEX "payload_locked_documents_rels_read_marks_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "read_marks_id";
  ALTER TABLE "read_marks" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "read_marks" CASCADE;`)
}
