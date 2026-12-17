import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_voice_samples_step" AS ENUM('read-aloud', 'introduction', 'weekend');
  CREATE TYPE "public"."enum_voice_samples_type" AS ENUM('audio/mp4', 'audio/ogg', 'audio/webm');
  CREATE TABLE "voice_samples" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"step" "enum_voice_samples_step" NOT NULL,
  	"type" "enum_voice_samples_type" NOT NULL,
  	"seconds" numeric NOT NULL,
  	"bytes" numeric NOT NULL,
  	"agreed_at" timestamp(3) with time zone NOT NULL,
  	"sent_at" timestamp(3) with time zone NOT NULL,
  	"file" varchar NOT NULL,
  	"deleted_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "voice_samples_id" integer;
  ALTER TABLE "voice_samples" ADD CONSTRAINT "voice_samples_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "voice_samples_learner_idx" ON "voice_samples" USING btree ("learner_id");
  CREATE INDEX "voice_samples_sent_at_idx" ON "voice_samples" USING btree ("sent_at");
  CREATE UNIQUE INDEX "voice_samples_file_idx" ON "voice_samples" USING btree ("file");
  CREATE INDEX "voice_samples_updated_at_idx" ON "voice_samples" USING btree ("updated_at");
  CREATE INDEX "voice_samples_created_at_idx" ON "voice_samples" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_voice_samples_fk" FOREIGN KEY ("voice_samples_id") REFERENCES "public"."voice_samples"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_voice_samples_id_idx" ON "payload_locked_documents_rels" USING btree ("voice_samples_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // Not the generated order: dropping the table with CASCADE takes the constraint along, and dropping that then fails.
  await db.execute(sql`
   ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_voice_samples_fk";
  DROP INDEX "payload_locked_documents_rels_voice_samples_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "voice_samples_id";
  DROP TABLE "voice_samples";
  DROP TYPE "public"."enum_voice_samples_step";
  DROP TYPE "public"."enum_voice_samples_type";`)
}
