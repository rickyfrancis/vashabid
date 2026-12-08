import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_vocabulary_added_how" AS ENUM('batch-path', 'added-from-page', 'starting-batch');
  CREATE TABLE "vocabulary" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"word_id" integer NOT NULL,
  	"added_how" "enum_vocabulary_added_how" NOT NULL,
  	"known" boolean DEFAULT false,
  	"retired" boolean DEFAULT false,
  	"added_at" timestamp(3) with time zone NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "learner_profiles" ADD COLUMN "daily_new_word_limit" numeric DEFAULT 20;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "vocabulary_id" integer;
  ALTER TABLE "vocabulary" ADD CONSTRAINT "vocabulary_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "vocabulary" ADD CONSTRAINT "vocabulary_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "vocabulary_learner_idx" ON "vocabulary" USING btree ("learner_id");
  CREATE INDEX "vocabulary_word_idx" ON "vocabulary" USING btree ("word_id");
  CREATE INDEX "vocabulary_added_at_idx" ON "vocabulary" USING btree ("added_at");
  CREATE INDEX "vocabulary_updated_at_idx" ON "vocabulary" USING btree ("updated_at");
  CREATE INDEX "vocabulary_created_at_idx" ON "vocabulary" USING btree ("created_at");
  CREATE UNIQUE INDEX "learner_word_idx" ON "vocabulary" USING btree ("learner_id","word_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_vocabulary_fk" FOREIGN KEY ("vocabulary_id") REFERENCES "public"."vocabulary"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_vocabulary_id_idx" ON "payload_locked_documents_rels" USING btree ("vocabulary_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // The link from locked documents goes first: dropping the table with CASCADE
  // would remove its constraint, and dropping that constraint afterwards fails.
  await db.execute(sql`
   ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_vocabulary_fk";
  DROP INDEX "payload_locked_documents_rels_vocabulary_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "vocabulary_id";
  ALTER TABLE "vocabulary" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "vocabulary" CASCADE;
  ALTER TABLE "learner_profiles" DROP COLUMN "daily_new_word_limit";
  DROP TYPE "public"."enum_vocabulary_added_how";`)
}
