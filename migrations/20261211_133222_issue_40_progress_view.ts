import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "progress_snapshots" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"day" timestamp(3) with time zone NOT NULL,
  	"captured_at" timestamp(3) with time zone NOT NULL,
  	"coverage_seen_spoken" numeric DEFAULT 0 NOT NULL,
  	"coverage_seen_written" numeric DEFAULT 0 NOT NULL,
  	"coverage_learnt_spoken" numeric DEFAULT 0 NOT NULL,
  	"coverage_learnt_written" numeric DEFAULT 0 NOT NULL,
  	"words_learning" numeric DEFAULT 0 NOT NULL,
  	"words_learnt" numeric DEFAULT 0 NOT NULL,
  	"words_known" numeric DEFAULT 0 NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "progress_snapshots_id" integer;
  ALTER TABLE "progress_snapshots" ADD CONSTRAINT "progress_snapshots_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "progress_snapshots_learner_idx" ON "progress_snapshots" USING btree ("learner_id");
  CREATE INDEX "progress_snapshots_day_idx" ON "progress_snapshots" USING btree ("day");
  CREATE INDEX "progress_snapshots_updated_at_idx" ON "progress_snapshots" USING btree ("updated_at");
  CREATE INDEX "progress_snapshots_created_at_idx" ON "progress_snapshots" USING btree ("created_at");
  CREATE UNIQUE INDEX "learner_day_idx" ON "progress_snapshots" USING btree ("learner_id","day");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_progress_snapshots_fk" FOREIGN KEY ("progress_snapshots_id") REFERENCES "public"."progress_snapshots"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_progress_snapshots_id_idx" ON "payload_locked_documents_rels" USING btree ("progress_snapshots_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_progress_snapshots_fk";
  DROP INDEX "payload_locked_documents_rels_progress_snapshots_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "progress_snapshots_id";
  ALTER TABLE "progress_snapshots" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "progress_snapshots" CASCADE;`)
}
