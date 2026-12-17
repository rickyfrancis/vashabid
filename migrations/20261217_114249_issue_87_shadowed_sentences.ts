import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_shadowed_sentences_rating" AS ENUM('easy', 'ok', 'hard');
  CREATE TABLE "shadowed_sentences" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"sentence" varchar NOT NULL,
  	"day" timestamp(3) with time zone NOT NULL,
  	"rating" "enum_shadowed_sentences_rating",
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "shadowed_sentences_id" integer;
  ALTER TABLE "shadowed_sentences" ADD CONSTRAINT "shadowed_sentences_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "shadowed_sentences_learner_idx" ON "shadowed_sentences" USING btree ("learner_id");
  CREATE INDEX "shadowed_sentences_updated_at_idx" ON "shadowed_sentences" USING btree ("updated_at");
  CREATE INDEX "shadowed_sentences_created_at_idx" ON "shadowed_sentences" USING btree ("created_at");
  CREATE UNIQUE INDEX "learner_sentence_day_idx" ON "shadowed_sentences" USING btree ("learner_id","sentence","day");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_shadowed_sentences_fk" FOREIGN KEY ("shadowed_sentences_id") REFERENCES "public"."shadowed_sentences"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_shadowed_sentences_id_idx" ON "payload_locked_documents_rels" USING btree ("shadowed_sentences_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "shadowed_sentences" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_shadowed_sentences_fk";
  
  DROP INDEX "payload_locked_documents_rels_shadowed_sentences_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "shadowed_sentences_id";
  DROP TABLE "shadowed_sentences";
  DROP TYPE "public"."enum_shadowed_sentences_rating";`)
}
