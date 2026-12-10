import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_exercise_results_grading" AS ENUM('exact', 'model-answer');
  CREATE TABLE "exercise_results_attempts" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"answered_at" timestamp(3) with time zone NOT NULL,
  	"correct" boolean DEFAULT false,
  	"items_right" numeric,
  	"items_total" numeric
  );
  
  CREATE TABLE "exercise_results" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"exercise_id" integer NOT NULL,
  	"grading" "enum_exercise_results_grading" NOT NULL,
  	"answered_at" timestamp(3) with time zone NOT NULL,
  	"correct" boolean DEFAULT false,
  	"items_right" numeric,
  	"items_total" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "grammar_done_marks" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"topic_id" integer NOT NULL,
  	"done" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exercise_results_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "grammar_done_marks_id" integer;
  ALTER TABLE "exercise_results_attempts" ADD CONSTRAINT "exercise_results_attempts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."exercise_results"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "exercise_results" ADD CONSTRAINT "exercise_results_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exercise_results" ADD CONSTRAINT "exercise_results_exercise_id_grammar_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."grammar_exercises"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "grammar_done_marks" ADD CONSTRAINT "grammar_done_marks_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "grammar_done_marks" ADD CONSTRAINT "grammar_done_marks_topic_id_grammar_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."grammar_topics"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "exercise_results_attempts_order_idx" ON "exercise_results_attempts" USING btree ("_order");
  CREATE INDEX "exercise_results_attempts_parent_id_idx" ON "exercise_results_attempts" USING btree ("_parent_id");
  CREATE INDEX "exercise_results_learner_idx" ON "exercise_results" USING btree ("learner_id");
  CREATE INDEX "exercise_results_exercise_idx" ON "exercise_results" USING btree ("exercise_id");
  CREATE INDEX "exercise_results_updated_at_idx" ON "exercise_results" USING btree ("updated_at");
  CREATE INDEX "exercise_results_created_at_idx" ON "exercise_results" USING btree ("created_at");
  CREATE UNIQUE INDEX "learner_exercise_idx" ON "exercise_results" USING btree ("learner_id","exercise_id");
  CREATE INDEX "grammar_done_marks_learner_idx" ON "grammar_done_marks" USING btree ("learner_id");
  CREATE INDEX "grammar_done_marks_topic_idx" ON "grammar_done_marks" USING btree ("topic_id");
  CREATE INDEX "grammar_done_marks_updated_at_idx" ON "grammar_done_marks" USING btree ("updated_at");
  CREATE INDEX "grammar_done_marks_created_at_idx" ON "grammar_done_marks" USING btree ("created_at");
  CREATE UNIQUE INDEX "learner_topic_idx" ON "grammar_done_marks" USING btree ("learner_id","topic_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exercise_results_fk" FOREIGN KEY ("exercise_results_id") REFERENCES "public"."exercise_results"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_grammar_done_marks_fk" FOREIGN KEY ("grammar_done_marks_id") REFERENCES "public"."grammar_done_marks"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_exercise_results_id_idx" ON "payload_locked_documents_rels" USING btree ("exercise_results_id");
  CREATE INDEX "payload_locked_documents_rels_grammar_done_marks_id_idx" ON "payload_locked_documents_rels" USING btree ("grammar_done_marks_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // The links from locked documents go first: `DROP TABLE … CASCADE` would
  // remove their constraints itself, and dropping them afterwards would fail.
  await db.execute(sql`
   ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exercise_results_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_grammar_done_marks_fk";
  DROP INDEX "payload_locked_documents_rels_exercise_results_id_idx";
  DROP INDEX "payload_locked_documents_rels_grammar_done_marks_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exercise_results_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "grammar_done_marks_id";
  ALTER TABLE "exercise_results_attempts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "exercise_results" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "grammar_done_marks" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "exercise_results_attempts" CASCADE;
  DROP TABLE "exercise_results" CASCADE;
  DROP TABLE "grammar_done_marks" CASCADE;
  DROP TYPE "public"."enum_exercise_results_grading";`)
}
