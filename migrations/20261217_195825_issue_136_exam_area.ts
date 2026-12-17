import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_exam_attempts_kind" AS ENUM('speaking', 'paper');
  CREATE TABLE "exam_profiles" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"exam_date" timestamp(3) with time zone,
  	"minutes_per_day" numeric,
  	"focus" boolean DEFAULT true,
  	"planned_day" timestamp(3) with time zone,
  	"planned_from" jsonb,
  	"shown" jsonb,
  	"short_day" boolean DEFAULT false,
  	"ticked" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "exam_attempts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"kind" "enum_exam_attempts_kind" NOT NULL,
  	"day" timestamp(3) with time zone NOT NULL,
  	"task_id" integer,
  	"name" varchar,
  	"hoeren_lesen" numeric,
  	"schreiben" numeric,
  	"sprechen" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_profiles_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_attempts_id" integer;
  ALTER TABLE "exam_profiles" ADD CONSTRAINT "exam_profiles_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_attempts" ADD CONSTRAINT "exam_attempts_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_attempts" ADD CONSTRAINT "exam_attempts_task_id_exam_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."exam_tasks"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "exam_profiles_learner_idx" ON "exam_profiles" USING btree ("learner_id");
  CREATE INDEX "exam_profiles_updated_at_idx" ON "exam_profiles" USING btree ("updated_at");
  CREATE INDEX "exam_profiles_created_at_idx" ON "exam_profiles" USING btree ("created_at");
  CREATE INDEX "exam_attempts_learner_idx" ON "exam_attempts" USING btree ("learner_id");
  CREATE INDEX "exam_attempts_task_idx" ON "exam_attempts" USING btree ("task_id");
  CREATE INDEX "exam_attempts_updated_at_idx" ON "exam_attempts" USING btree ("updated_at");
  CREATE INDEX "exam_attempts_created_at_idx" ON "exam_attempts" USING btree ("created_at");
  CREATE UNIQUE INDEX "learner_task_day_idx" ON "exam_attempts" USING btree ("learner_id","task_id","day");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_profiles_fk" FOREIGN KEY ("exam_profiles_id") REFERENCES "public"."exam_profiles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_attempts_fk" FOREIGN KEY ("exam_attempts_id") REFERENCES "public"."exam_attempts"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_exam_profiles_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_profiles_id");
  CREATE INDEX "payload_locked_documents_rels_exam_attempts_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_attempts_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // Not the generated order: dropping a table with CASCADE takes the constraint along, and dropping that then fails.
  await db.execute(sql`
   ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exam_profiles_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exam_attempts_fk";
  DROP INDEX "payload_locked_documents_rels_exam_profiles_id_idx";
  DROP INDEX "payload_locked_documents_rels_exam_attempts_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_profiles_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_attempts_id";
  DROP TABLE "exam_profiles";
  DROP TABLE "exam_attempts";
  DROP TYPE "public"."enum_exam_attempts_kind";`)
}
