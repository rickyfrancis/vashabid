import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_grammar_exercises_exercise_type" AS ENUM('fill-in', 'multiple-choice', 'drag-text', 'mark-words');
  CREATE TYPE "public"."enum_grammar_exercises_grading" AS ENUM('exact', 'model-answer');
  CREATE TYPE "public"."enum_grammar_exercises_cefr_level" AS ENUM('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
  CREATE TYPE "public"."enum_grammar_exercises_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_grammar_exercises_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__grammar_exercises_v_version_exercise_type" AS ENUM('fill-in', 'multiple-choice', 'drag-text', 'mark-words');
  CREATE TYPE "public"."enum__grammar_exercises_v_version_grading" AS ENUM('exact', 'model-answer');
  CREATE TYPE "public"."enum__grammar_exercises_v_version_cefr_level" AS ENUM('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
  CREATE TYPE "public"."enum__grammar_exercises_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__grammar_exercises_v_version_status" AS ENUM('draft', 'published');
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'grammar-exercises' BEFORE 'examples';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'grammar-exercises' BEFORE 'examples';
  CREATE TABLE "grammar_exercises_answers_alternatives" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"alternative" varchar
  );
  
  CREATE TABLE "grammar_exercises_answers" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"answer" varchar
  );
  
  CREATE TABLE "grammar_exercises_options" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"option" varchar
  );
  
  CREATE TABLE "grammar_exercises" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"topic_id" integer,
  	"set" varchar,
  	"order" numeric,
  	"exercise_type" "enum_grammar_exercises_exercise_type",
  	"grading" "enum_grammar_exercises_grading" DEFAULT 'exact',
  	"instructions" varchar,
  	"prompt" varchar,
  	"hint" varchar,
  	"cefr_level" "enum_grammar_exercises_cefr_level",
  	"lifecycle_status" "enum_grammar_exercises_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_grammar_exercises_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_grammar_exercises_v_version_answers_alternatives" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"alternative" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_grammar_exercises_v_version_answers" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"answer" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_grammar_exercises_v_version_options" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"option" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_grammar_exercises_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_topic_id" integer,
  	"version_set" varchar,
  	"version_order" numeric,
  	"version_exercise_type" "enum__grammar_exercises_v_version_exercise_type",
  	"version_grading" "enum__grammar_exercises_v_version_grading" DEFAULT 'exact',
  	"version_instructions" varchar,
  	"version_prompt" varchar,
  	"version_hint" varchar,
  	"version_cefr_level" "enum__grammar_exercises_v_version_cefr_level",
  	"version_lifecycle_status" "enum__grammar_exercises_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__grammar_exercises_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "grammar_exercises_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "grammar_exercises_id" integer;
  ALTER TABLE "grammar_exercises_answers_alternatives" ADD CONSTRAINT "grammar_exercises_answers_alternatives_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grammar_exercises_answers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "grammar_exercises_answers" ADD CONSTRAINT "grammar_exercises_answers_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grammar_exercises"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "grammar_exercises_options" ADD CONSTRAINT "grammar_exercises_options_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grammar_exercises"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "grammar_exercises" ADD CONSTRAINT "grammar_exercises_topic_id_grammar_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."grammar_topics"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_grammar_exercises_v_version_answers_alternatives" ADD CONSTRAINT "_grammar_exercises_v_version_answers_alternatives_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_grammar_exercises_v_version_answers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_grammar_exercises_v_version_answers" ADD CONSTRAINT "_grammar_exercises_v_version_answers_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_grammar_exercises_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_grammar_exercises_v_version_options" ADD CONSTRAINT "_grammar_exercises_v_version_options_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_grammar_exercises_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_grammar_exercises_v" ADD CONSTRAINT "_grammar_exercises_v_parent_id_grammar_exercises_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."grammar_exercises"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_grammar_exercises_v" ADD CONSTRAINT "_grammar_exercises_v_version_topic_id_grammar_topics_id_fk" FOREIGN KEY ("version_topic_id") REFERENCES "public"."grammar_topics"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "grammar_exercises_answers_alternatives_order_idx" ON "grammar_exercises_answers_alternatives" USING btree ("_order");
  CREATE INDEX "grammar_exercises_answers_alternatives_parent_id_idx" ON "grammar_exercises_answers_alternatives" USING btree ("_parent_id");
  CREATE INDEX "grammar_exercises_answers_order_idx" ON "grammar_exercises_answers" USING btree ("_order");
  CREATE INDEX "grammar_exercises_answers_parent_id_idx" ON "grammar_exercises_answers" USING btree ("_parent_id");
  CREATE INDEX "grammar_exercises_options_order_idx" ON "grammar_exercises_options" USING btree ("_order");
  CREATE INDEX "grammar_exercises_options_parent_id_idx" ON "grammar_exercises_options" USING btree ("_parent_id");
  CREATE INDEX "grammar_exercises_topic_idx" ON "grammar_exercises" USING btree ("topic_id");
  CREATE INDEX "grammar_exercises_set_idx" ON "grammar_exercises" USING btree ("set");
  CREATE INDEX "grammar_exercises_lifecycle_status_idx" ON "grammar_exercises" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "grammar_exercises_import_key_idx" ON "grammar_exercises" USING btree ("import_key");
  CREATE INDEX "grammar_exercises_edited_idx" ON "grammar_exercises" USING btree ("edited");
  CREATE INDEX "grammar_exercises_open_import_conflict_idx" ON "grammar_exercises" USING btree ("open_import_conflict");
  CREATE INDEX "grammar_exercises_updated_at_idx" ON "grammar_exercises" USING btree ("updated_at");
  CREATE INDEX "grammar_exercises_created_at_idx" ON "grammar_exercises" USING btree ("created_at");
  CREATE INDEX "grammar_exercises__status_idx" ON "grammar_exercises" USING btree ("_status");
  CREATE INDEX "_grammar_exercises_v_version_answers_alternatives_order_idx" ON "_grammar_exercises_v_version_answers_alternatives" USING btree ("_order");
  CREATE INDEX "_grammar_exercises_v_version_answers_alternatives_parent_id_idx" ON "_grammar_exercises_v_version_answers_alternatives" USING btree ("_parent_id");
  CREATE INDEX "_grammar_exercises_v_version_answers_order_idx" ON "_grammar_exercises_v_version_answers" USING btree ("_order");
  CREATE INDEX "_grammar_exercises_v_version_answers_parent_id_idx" ON "_grammar_exercises_v_version_answers" USING btree ("_parent_id");
  CREATE INDEX "_grammar_exercises_v_version_options_order_idx" ON "_grammar_exercises_v_version_options" USING btree ("_order");
  CREATE INDEX "_grammar_exercises_v_version_options_parent_id_idx" ON "_grammar_exercises_v_version_options" USING btree ("_parent_id");
  CREATE INDEX "_grammar_exercises_v_parent_idx" ON "_grammar_exercises_v" USING btree ("parent_id");
  CREATE INDEX "_grammar_exercises_v_version_version_topic_idx" ON "_grammar_exercises_v" USING btree ("version_topic_id");
  CREATE INDEX "_grammar_exercises_v_version_version_set_idx" ON "_grammar_exercises_v" USING btree ("version_set");
  CREATE INDEX "_grammar_exercises_v_version_version_lifecycle_status_idx" ON "_grammar_exercises_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_grammar_exercises_v_version_version_import_key_idx" ON "_grammar_exercises_v" USING btree ("version_import_key");
  CREATE INDEX "_grammar_exercises_v_version_version_edited_idx" ON "_grammar_exercises_v" USING btree ("version_edited");
  CREATE INDEX "_grammar_exercises_v_version_version_open_import_conflic_idx" ON "_grammar_exercises_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_grammar_exercises_v_version_version_updated_at_idx" ON "_grammar_exercises_v" USING btree ("version_updated_at");
  CREATE INDEX "_grammar_exercises_v_version_version_created_at_idx" ON "_grammar_exercises_v" USING btree ("version_created_at");
  CREATE INDEX "_grammar_exercises_v_version_version__status_idx" ON "_grammar_exercises_v" USING btree ("version__status");
  CREATE INDEX "_grammar_exercises_v_created_at_idx" ON "_grammar_exercises_v" USING btree ("created_at");
  CREATE INDEX "_grammar_exercises_v_updated_at_idx" ON "_grammar_exercises_v" USING btree ("updated_at");
  CREATE INDEX "_grammar_exercises_v_latest_idx" ON "_grammar_exercises_v" USING btree ("latest");
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_grammar_exercises_fk" FOREIGN KEY ("grammar_exercises_id") REFERENCES "public"."grammar_exercises"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_grammar_exercises_fk" FOREIGN KEY ("grammar_exercises_id") REFERENCES "public"."grammar_exercises"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "import_conflicts_rels_grammar_exercises_id_idx" ON "import_conflicts_rels" USING btree ("grammar_exercises_id");
  CREATE INDEX "payload_locked_documents_rels_grammar_exercises_id_idx" ON "payload_locked_documents_rels" USING btree ("grammar_exercises_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Hand-edited: links, run counts and conflicts that name an exercise go
  // first (the collection and its enum values are about to), and the links'
  // foreign keys go with the exercises' table (DROP TABLE … CASCADE).
  await db.execute(sql`
   DELETE FROM "import_conflicts_rels" WHERE "grammar_exercises_id" IS NOT NULL;
  DELETE FROM "payload_locked_documents_rels" WHERE "grammar_exercises_id" IS NOT NULL;
  DELETE FROM "import_runs_counts" WHERE "collection" = 'grammar-exercises';
  DELETE FROM "import_conflicts" WHERE "collection" = 'grammar-exercises';
  ALTER TABLE "grammar_exercises_answers_alternatives" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "grammar_exercises_answers" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "grammar_exercises_options" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "grammar_exercises" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_grammar_exercises_v_version_answers_alternatives" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_grammar_exercises_v_version_answers" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_grammar_exercises_v_version_options" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_grammar_exercises_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "grammar_exercises_answers_alternatives" CASCADE;
  DROP TABLE "grammar_exercises_answers" CASCADE;
  DROP TABLE "grammar_exercises_options" CASCADE;
  DROP TABLE "grammar_exercises" CASCADE;
  DROP TABLE "_grammar_exercises_v_version_answers_alternatives" CASCADE;
  DROP TABLE "_grammar_exercises_v_version_answers" CASCADE;
  DROP TABLE "_grammar_exercises_v_version_options" CASCADE;
  DROP TABLE "_grammar_exercises_v" CASCADE;
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_counts_collection";
  CREATE TYPE "public"."enum_import_runs_counts_collection" AS ENUM('gender-rules', 'words', 'batches', 'grammar-topics', 'examples', 'cefr-milestones');
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_counts_collection" USING "collection"::"public"."enum_import_runs_counts_collection";
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('gender-rules', 'words', 'batches', 'grammar-topics', 'examples');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "import_conflicts_rels_grammar_exercises_id_idx";
  DROP INDEX "payload_locked_documents_rels_grammar_exercises_id_idx";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "grammar_exercises_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "grammar_exercises_id";
  DROP TYPE "public"."enum_grammar_exercises_exercise_type";
  DROP TYPE "public"."enum_grammar_exercises_grading";
  DROP TYPE "public"."enum_grammar_exercises_cefr_level";
  DROP TYPE "public"."enum_grammar_exercises_lifecycle_status";
  DROP TYPE "public"."enum_grammar_exercises_status";
  DROP TYPE "public"."enum__grammar_exercises_v_version_exercise_type";
  DROP TYPE "public"."enum__grammar_exercises_v_version_grading";
  DROP TYPE "public"."enum__grammar_exercises_v_version_cefr_level";
  DROP TYPE "public"."enum__grammar_exercises_v_version_lifecycle_status";
  DROP TYPE "public"."enum__grammar_exercises_v_version_status";`)
}
