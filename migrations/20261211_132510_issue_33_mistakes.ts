import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_grammar_mistakes_relevance" AS ENUM('learner', 'vocabulary', 'typo', 'spelling-rule', 'idiom', 'loanword', 'rare-word', 'abbreviation', 'advanced', 'style', 'proper-name');
  CREATE TYPE "public"."enum_grammar_mistakes_source" AS ENUM('languagetool', 'worter');
  CREATE TYPE "public"."enum_grammar_mistakes_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_grammar_mistakes_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__grammar_mistakes_v_version_relevance" AS ENUM('learner', 'vocabulary', 'typo', 'spelling-rule', 'idiom', 'loanword', 'rare-word', 'abbreviation', 'advanced', 'style', 'proper-name');
  CREATE TYPE "public"."enum__grammar_mistakes_v_version_source" AS ENUM('languagetool', 'worter');
  CREATE TYPE "public"."enum__grammar_mistakes_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__grammar_mistakes_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_learner_errors_levels_level" AS ENUM('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
  CREATE TYPE "public"."enum_learner_errors_examples_level" AS ENUM('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
  CREATE TYPE "public"."enum_learner_errors_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_learner_errors_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__learner_errors_v_version_levels_level" AS ENUM('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
  CREATE TYPE "public"."enum__learner_errors_v_version_examples_level" AS ENUM('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
  CREATE TYPE "public"."enum__learner_errors_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__learner_errors_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_false_friends_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_false_friends_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__false_friends_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__false_friends_v_version_status" AS ENUM('draft', 'published');
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'grammar-mistakes' BEFORE 'examples';
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'learner-errors' BEFORE 'examples';
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'false-friends' BEFORE 'examples';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'grammar-mistakes' BEFORE 'examples';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'learner-errors' BEFORE 'examples';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'false-friends' BEFORE 'examples';
  CREATE TABLE "grammar_mistakes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"topic_id" integer,
  	"wrong" varchar,
  	"correction" varchar,
  	"correct" varchar,
  	"english_message" varchar,
  	"german_message" varchar,
  	"learner_relevant" boolean DEFAULT false,
  	"relevance" "enum_grammar_mistakes_relevance",
  	"source" "enum_grammar_mistakes_source",
  	"rule_id" varchar,
  	"category" varchar,
  	"link" varchar,
  	"lifecycle_status" "enum_grammar_mistakes_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_grammar_mistakes_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "grammar_mistakes_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"words_id" integer
  );
  
  CREATE TABLE "_grammar_mistakes_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_title" varchar,
  	"version_topic_id" integer,
  	"version_wrong" varchar,
  	"version_correction" varchar,
  	"version_correct" varchar,
  	"version_english_message" varchar,
  	"version_german_message" varchar,
  	"version_learner_relevant" boolean DEFAULT false,
  	"version_relevance" "enum__grammar_mistakes_v_version_relevance",
  	"version_source" "enum__grammar_mistakes_v_version_source",
  	"version_rule_id" varchar,
  	"version_category" varchar,
  	"version_link" varchar,
  	"version_lifecycle_status" "enum__grammar_mistakes_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__grammar_mistakes_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "_grammar_mistakes_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"words_id" integer
  );
  
  CREATE TABLE "learner_errors_levels" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"level" "enum_learner_errors_levels_level",
  	"texts" numeric,
  	"words" numeric,
  	"errors" numeric,
  	"per100_words" numeric
  );
  
  CREATE TABLE "learner_errors_examples" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"learner_sentence" varchar,
  	"corrected_sentence" varchar,
  	"level" "enum_learner_errors_examples_level",
  	"topic_id" integer,
  	"text_id" varchar
  );
  
  CREATE TABLE "learner_errors" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"error_type" varchar,
  	"topic_id" integer,
  	"description" varchar,
  	"lifecycle_status" "enum_learner_errors_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_learner_errors_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_learner_errors_v_version_levels" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"level" "enum__learner_errors_v_version_levels_level",
  	"texts" numeric,
  	"words" numeric,
  	"errors" numeric,
  	"per100_words" numeric,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_learner_errors_v_version_examples" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_sentence" varchar,
  	"corrected_sentence" varchar,
  	"level" "enum__learner_errors_v_version_examples_level",
  	"topic_id" integer,
  	"text_id" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_learner_errors_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_error_type" varchar,
  	"version_topic_id" integer,
  	"version_description" varchar,
  	"version_lifecycle_status" "enum__learner_errors_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__learner_errors_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "false_friends" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"german" varchar,
  	"word_id" integer,
  	"means" varchar,
  	"not_means" varchar,
  	"english_word_german" varchar,
  	"example" varchar,
  	"lifecycle_status" "enum_false_friends_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_false_friends_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_false_friends_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_german" varchar,
  	"version_word_id" integer,
  	"version_means" varchar,
  	"version_not_means" varchar,
  	"version_english_word_german" varchar,
  	"version_example" varchar,
  	"version_lifecycle_status" "enum__false_friends_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__false_friends_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "grammar_mistakes_id" integer;
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "learner_errors_id" integer;
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "false_friends_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "grammar_mistakes_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "learner_errors_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "false_friends_id" integer;
  ALTER TABLE "grammar_mistakes" ADD CONSTRAINT "grammar_mistakes_topic_id_grammar_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."grammar_topics"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "grammar_mistakes_rels" ADD CONSTRAINT "grammar_mistakes_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."grammar_mistakes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "grammar_mistakes_rels" ADD CONSTRAINT "grammar_mistakes_rels_words_fk" FOREIGN KEY ("words_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_grammar_mistakes_v" ADD CONSTRAINT "_grammar_mistakes_v_parent_id_grammar_mistakes_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."grammar_mistakes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_grammar_mistakes_v" ADD CONSTRAINT "_grammar_mistakes_v_version_topic_id_grammar_topics_id_fk" FOREIGN KEY ("version_topic_id") REFERENCES "public"."grammar_topics"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_grammar_mistakes_v_rels" ADD CONSTRAINT "_grammar_mistakes_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_grammar_mistakes_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_grammar_mistakes_v_rels" ADD CONSTRAINT "_grammar_mistakes_v_rels_words_fk" FOREIGN KEY ("words_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "learner_errors_levels" ADD CONSTRAINT "learner_errors_levels_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."learner_errors"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "learner_errors_examples" ADD CONSTRAINT "learner_errors_examples_topic_id_grammar_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."grammar_topics"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "learner_errors_examples" ADD CONSTRAINT "learner_errors_examples_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."learner_errors"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "learner_errors" ADD CONSTRAINT "learner_errors_topic_id_grammar_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."grammar_topics"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_learner_errors_v_version_levels" ADD CONSTRAINT "_learner_errors_v_version_levels_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_learner_errors_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_learner_errors_v_version_examples" ADD CONSTRAINT "_learner_errors_v_version_examples_topic_id_grammar_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."grammar_topics"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_learner_errors_v_version_examples" ADD CONSTRAINT "_learner_errors_v_version_examples_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_learner_errors_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_learner_errors_v" ADD CONSTRAINT "_learner_errors_v_parent_id_learner_errors_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."learner_errors"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_learner_errors_v" ADD CONSTRAINT "_learner_errors_v_version_topic_id_grammar_topics_id_fk" FOREIGN KEY ("version_topic_id") REFERENCES "public"."grammar_topics"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "false_friends" ADD CONSTRAINT "false_friends_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_false_friends_v" ADD CONSTRAINT "_false_friends_v_parent_id_false_friends_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."false_friends"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_false_friends_v" ADD CONSTRAINT "_false_friends_v_version_word_id_words_id_fk" FOREIGN KEY ("version_word_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "grammar_mistakes_topic_idx" ON "grammar_mistakes" USING btree ("topic_id");
  CREATE INDEX "grammar_mistakes_learner_relevant_idx" ON "grammar_mistakes" USING btree ("learner_relevant");
  CREATE INDEX "grammar_mistakes_relevance_idx" ON "grammar_mistakes" USING btree ("relevance");
  CREATE INDEX "grammar_mistakes_lifecycle_status_idx" ON "grammar_mistakes" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "grammar_mistakes_import_key_idx" ON "grammar_mistakes" USING btree ("import_key");
  CREATE INDEX "grammar_mistakes_edited_idx" ON "grammar_mistakes" USING btree ("edited");
  CREATE INDEX "grammar_mistakes_open_import_conflict_idx" ON "grammar_mistakes" USING btree ("open_import_conflict");
  CREATE INDEX "grammar_mistakes_updated_at_idx" ON "grammar_mistakes" USING btree ("updated_at");
  CREATE INDEX "grammar_mistakes_created_at_idx" ON "grammar_mistakes" USING btree ("created_at");
  CREATE INDEX "grammar_mistakes__status_idx" ON "grammar_mistakes" USING btree ("_status");
  CREATE INDEX "grammar_mistakes_rels_order_idx" ON "grammar_mistakes_rels" USING btree ("order");
  CREATE INDEX "grammar_mistakes_rels_parent_idx" ON "grammar_mistakes_rels" USING btree ("parent_id");
  CREATE INDEX "grammar_mistakes_rels_path_idx" ON "grammar_mistakes_rels" USING btree ("path");
  CREATE INDEX "grammar_mistakes_rels_words_id_idx" ON "grammar_mistakes_rels" USING btree ("words_id");
  CREATE INDEX "_grammar_mistakes_v_parent_idx" ON "_grammar_mistakes_v" USING btree ("parent_id");
  CREATE INDEX "_grammar_mistakes_v_version_version_topic_idx" ON "_grammar_mistakes_v" USING btree ("version_topic_id");
  CREATE INDEX "_grammar_mistakes_v_version_version_learner_relevant_idx" ON "_grammar_mistakes_v" USING btree ("version_learner_relevant");
  CREATE INDEX "_grammar_mistakes_v_version_version_relevance_idx" ON "_grammar_mistakes_v" USING btree ("version_relevance");
  CREATE INDEX "_grammar_mistakes_v_version_version_lifecycle_status_idx" ON "_grammar_mistakes_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_grammar_mistakes_v_version_version_import_key_idx" ON "_grammar_mistakes_v" USING btree ("version_import_key");
  CREATE INDEX "_grammar_mistakes_v_version_version_edited_idx" ON "_grammar_mistakes_v" USING btree ("version_edited");
  CREATE INDEX "_grammar_mistakes_v_version_version_open_import_conflict_idx" ON "_grammar_mistakes_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_grammar_mistakes_v_version_version_updated_at_idx" ON "_grammar_mistakes_v" USING btree ("version_updated_at");
  CREATE INDEX "_grammar_mistakes_v_version_version_created_at_idx" ON "_grammar_mistakes_v" USING btree ("version_created_at");
  CREATE INDEX "_grammar_mistakes_v_version_version__status_idx" ON "_grammar_mistakes_v" USING btree ("version__status");
  CREATE INDEX "_grammar_mistakes_v_created_at_idx" ON "_grammar_mistakes_v" USING btree ("created_at");
  CREATE INDEX "_grammar_mistakes_v_updated_at_idx" ON "_grammar_mistakes_v" USING btree ("updated_at");
  CREATE INDEX "_grammar_mistakes_v_latest_idx" ON "_grammar_mistakes_v" USING btree ("latest");
  CREATE INDEX "_grammar_mistakes_v_rels_order_idx" ON "_grammar_mistakes_v_rels" USING btree ("order");
  CREATE INDEX "_grammar_mistakes_v_rels_parent_idx" ON "_grammar_mistakes_v_rels" USING btree ("parent_id");
  CREATE INDEX "_grammar_mistakes_v_rels_path_idx" ON "_grammar_mistakes_v_rels" USING btree ("path");
  CREATE INDEX "_grammar_mistakes_v_rels_words_id_idx" ON "_grammar_mistakes_v_rels" USING btree ("words_id");
  CREATE INDEX "learner_errors_levels_order_idx" ON "learner_errors_levels" USING btree ("_order");
  CREATE INDEX "learner_errors_levels_parent_id_idx" ON "learner_errors_levels" USING btree ("_parent_id");
  CREATE INDEX "learner_errors_examples_order_idx" ON "learner_errors_examples" USING btree ("_order");
  CREATE INDEX "learner_errors_examples_parent_id_idx" ON "learner_errors_examples" USING btree ("_parent_id");
  CREATE INDEX "learner_errors_examples_topic_idx" ON "learner_errors_examples" USING btree ("topic_id");
  CREATE INDEX "learner_errors_topic_idx" ON "learner_errors" USING btree ("topic_id");
  CREATE INDEX "learner_errors_lifecycle_status_idx" ON "learner_errors" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "learner_errors_import_key_idx" ON "learner_errors" USING btree ("import_key");
  CREATE INDEX "learner_errors_edited_idx" ON "learner_errors" USING btree ("edited");
  CREATE INDEX "learner_errors_open_import_conflict_idx" ON "learner_errors" USING btree ("open_import_conflict");
  CREATE INDEX "learner_errors_updated_at_idx" ON "learner_errors" USING btree ("updated_at");
  CREATE INDEX "learner_errors_created_at_idx" ON "learner_errors" USING btree ("created_at");
  CREATE INDEX "learner_errors__status_idx" ON "learner_errors" USING btree ("_status");
  CREATE INDEX "_learner_errors_v_version_levels_order_idx" ON "_learner_errors_v_version_levels" USING btree ("_order");
  CREATE INDEX "_learner_errors_v_version_levels_parent_id_idx" ON "_learner_errors_v_version_levels" USING btree ("_parent_id");
  CREATE INDEX "_learner_errors_v_version_examples_order_idx" ON "_learner_errors_v_version_examples" USING btree ("_order");
  CREATE INDEX "_learner_errors_v_version_examples_parent_id_idx" ON "_learner_errors_v_version_examples" USING btree ("_parent_id");
  CREATE INDEX "_learner_errors_v_version_examples_topic_idx" ON "_learner_errors_v_version_examples" USING btree ("topic_id");
  CREATE INDEX "_learner_errors_v_parent_idx" ON "_learner_errors_v" USING btree ("parent_id");
  CREATE INDEX "_learner_errors_v_version_version_topic_idx" ON "_learner_errors_v" USING btree ("version_topic_id");
  CREATE INDEX "_learner_errors_v_version_version_lifecycle_status_idx" ON "_learner_errors_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_learner_errors_v_version_version_import_key_idx" ON "_learner_errors_v" USING btree ("version_import_key");
  CREATE INDEX "_learner_errors_v_version_version_edited_idx" ON "_learner_errors_v" USING btree ("version_edited");
  CREATE INDEX "_learner_errors_v_version_version_open_import_conflict_idx" ON "_learner_errors_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_learner_errors_v_version_version_updated_at_idx" ON "_learner_errors_v" USING btree ("version_updated_at");
  CREATE INDEX "_learner_errors_v_version_version_created_at_idx" ON "_learner_errors_v" USING btree ("version_created_at");
  CREATE INDEX "_learner_errors_v_version_version__status_idx" ON "_learner_errors_v" USING btree ("version__status");
  CREATE INDEX "_learner_errors_v_created_at_idx" ON "_learner_errors_v" USING btree ("created_at");
  CREATE INDEX "_learner_errors_v_updated_at_idx" ON "_learner_errors_v" USING btree ("updated_at");
  CREATE INDEX "_learner_errors_v_latest_idx" ON "_learner_errors_v" USING btree ("latest");
  CREATE INDEX "false_friends_german_idx" ON "false_friends" USING btree ("german");
  CREATE INDEX "false_friends_word_idx" ON "false_friends" USING btree ("word_id");
  CREATE INDEX "false_friends_lifecycle_status_idx" ON "false_friends" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "false_friends_import_key_idx" ON "false_friends" USING btree ("import_key");
  CREATE INDEX "false_friends_edited_idx" ON "false_friends" USING btree ("edited");
  CREATE INDEX "false_friends_open_import_conflict_idx" ON "false_friends" USING btree ("open_import_conflict");
  CREATE INDEX "false_friends_updated_at_idx" ON "false_friends" USING btree ("updated_at");
  CREATE INDEX "false_friends_created_at_idx" ON "false_friends" USING btree ("created_at");
  CREATE INDEX "false_friends__status_idx" ON "false_friends" USING btree ("_status");
  CREATE INDEX "_false_friends_v_parent_idx" ON "_false_friends_v" USING btree ("parent_id");
  CREATE INDEX "_false_friends_v_version_version_german_idx" ON "_false_friends_v" USING btree ("version_german");
  CREATE INDEX "_false_friends_v_version_version_word_idx" ON "_false_friends_v" USING btree ("version_word_id");
  CREATE INDEX "_false_friends_v_version_version_lifecycle_status_idx" ON "_false_friends_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_false_friends_v_version_version_import_key_idx" ON "_false_friends_v" USING btree ("version_import_key");
  CREATE INDEX "_false_friends_v_version_version_edited_idx" ON "_false_friends_v" USING btree ("version_edited");
  CREATE INDEX "_false_friends_v_version_version_open_import_conflict_idx" ON "_false_friends_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_false_friends_v_version_version_updated_at_idx" ON "_false_friends_v" USING btree ("version_updated_at");
  CREATE INDEX "_false_friends_v_version_version_created_at_idx" ON "_false_friends_v" USING btree ("version_created_at");
  CREATE INDEX "_false_friends_v_version_version__status_idx" ON "_false_friends_v" USING btree ("version__status");
  CREATE INDEX "_false_friends_v_created_at_idx" ON "_false_friends_v" USING btree ("created_at");
  CREATE INDEX "_false_friends_v_updated_at_idx" ON "_false_friends_v" USING btree ("updated_at");
  CREATE INDEX "_false_friends_v_latest_idx" ON "_false_friends_v" USING btree ("latest");
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_grammar_mistakes_fk" FOREIGN KEY ("grammar_mistakes_id") REFERENCES "public"."grammar_mistakes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_learner_errors_fk" FOREIGN KEY ("learner_errors_id") REFERENCES "public"."learner_errors"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_false_friends_fk" FOREIGN KEY ("false_friends_id") REFERENCES "public"."false_friends"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_grammar_mistakes_fk" FOREIGN KEY ("grammar_mistakes_id") REFERENCES "public"."grammar_mistakes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_learner_errors_fk" FOREIGN KEY ("learner_errors_id") REFERENCES "public"."learner_errors"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_false_friends_fk" FOREIGN KEY ("false_friends_id") REFERENCES "public"."false_friends"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "import_conflicts_rels_grammar_mistakes_id_idx" ON "import_conflicts_rels" USING btree ("grammar_mistakes_id");
  CREATE INDEX "import_conflicts_rels_learner_errors_id_idx" ON "import_conflicts_rels" USING btree ("learner_errors_id");
  CREATE INDEX "import_conflicts_rels_false_friends_id_idx" ON "import_conflicts_rels" USING btree ("false_friends_id");
  CREATE INDEX "payload_locked_documents_rels_grammar_mistakes_id_idx" ON "payload_locked_documents_rels" USING btree ("grammar_mistakes_id");
  CREATE INDEX "payload_locked_documents_rels_learner_errors_id_idx" ON "payload_locked_documents_rels" USING btree ("learner_errors_id");
  CREATE INDEX "payload_locked_documents_rels_false_friends_id_idx" ON "payload_locked_documents_rels" USING btree ("false_friends_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // Before the tables go: the rows naming the three collections (the enums
  // below cannot narrow while they exist) and the constraints on them (the
  // generated statements dropped those after the `DROP TABLE ... CASCADE`,
  // which had already removed them).
  await db.execute(sql`
  DELETE FROM "import_runs_counts" WHERE "collection"::text = 'grammar-mistakes';
  DELETE FROM "import_runs_counts" WHERE "collection"::text = 'learner-errors';
  DELETE FROM "import_runs_counts" WHERE "collection"::text = 'false-friends';
  DELETE FROM "import_conflicts" WHERE "collection"::text = 'grammar-mistakes';
  DELETE FROM "import_conflicts" WHERE "collection"::text = 'learner-errors';
  DELETE FROM "import_conflicts" WHERE "collection"::text = 'false-friends';
  DELETE FROM "payload_locked_documents_rels" WHERE "grammar_mistakes_id" IS NOT NULL;
  DELETE FROM "payload_locked_documents_rels" WHERE "learner_errors_id" IS NOT NULL;
  DELETE FROM "payload_locked_documents_rels" WHERE "false_friends_id" IS NOT NULL;
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT "import_conflicts_rels_grammar_mistakes_fk";
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT "import_conflicts_rels_learner_errors_fk";
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT "import_conflicts_rels_false_friends_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_grammar_mistakes_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_learner_errors_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_false_friends_fk";
   ALTER TABLE "grammar_mistakes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "grammar_mistakes_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_grammar_mistakes_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_grammar_mistakes_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "learner_errors_levels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "learner_errors_examples" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "learner_errors" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_learner_errors_v_version_levels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_learner_errors_v_version_examples" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_learner_errors_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "false_friends" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_false_friends_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "grammar_mistakes" CASCADE;
  DROP TABLE "grammar_mistakes_rels" CASCADE;
  DROP TABLE "_grammar_mistakes_v" CASCADE;
  DROP TABLE "_grammar_mistakes_v_rels" CASCADE;
  DROP TABLE "learner_errors_levels" CASCADE;
  DROP TABLE "learner_errors_examples" CASCADE;
  DROP TABLE "learner_errors" CASCADE;
  DROP TABLE "_learner_errors_v_version_levels" CASCADE;
  DROP TABLE "_learner_errors_v_version_examples" CASCADE;
  DROP TABLE "_learner_errors_v" CASCADE;
  DROP TABLE "false_friends" CASCADE;
  DROP TABLE "_false_friends_v" CASCADE;
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_counts_collection";
  CREATE TYPE "public"."enum_import_runs_counts_collection" AS ENUM('gender-rules', 'topic-tags', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'examples', 'reading-pool', 'graded-input-links', 'phrases', 'cefr-milestones');
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_counts_collection" USING "collection"::"public"."enum_import_runs_counts_collection";
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('gender-rules', 'topic-tags', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'examples', 'reading-pool', 'graded-input-links', 'phrases');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "import_conflicts_rels_grammar_mistakes_id_idx";
  DROP INDEX "import_conflicts_rels_learner_errors_id_idx";
  DROP INDEX "import_conflicts_rels_false_friends_id_idx";
  DROP INDEX "payload_locked_documents_rels_grammar_mistakes_id_idx";
  DROP INDEX "payload_locked_documents_rels_learner_errors_id_idx";
  DROP INDEX "payload_locked_documents_rels_false_friends_id_idx";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "grammar_mistakes_id";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "learner_errors_id";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "false_friends_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "grammar_mistakes_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "learner_errors_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "false_friends_id";
  DROP TYPE "public"."enum_grammar_mistakes_relevance";
  DROP TYPE "public"."enum_grammar_mistakes_source";
  DROP TYPE "public"."enum_grammar_mistakes_lifecycle_status";
  DROP TYPE "public"."enum_grammar_mistakes_status";
  DROP TYPE "public"."enum__grammar_mistakes_v_version_relevance";
  DROP TYPE "public"."enum__grammar_mistakes_v_version_source";
  DROP TYPE "public"."enum__grammar_mistakes_v_version_lifecycle_status";
  DROP TYPE "public"."enum__grammar_mistakes_v_version_status";
  DROP TYPE "public"."enum_learner_errors_levels_level";
  DROP TYPE "public"."enum_learner_errors_examples_level";
  DROP TYPE "public"."enum_learner_errors_lifecycle_status";
  DROP TYPE "public"."enum_learner_errors_status";
  DROP TYPE "public"."enum__learner_errors_v_version_levels_level";
  DROP TYPE "public"."enum__learner_errors_v_version_examples_level";
  DROP TYPE "public"."enum__learner_errors_v_version_lifecycle_status";
  DROP TYPE "public"."enum__learner_errors_v_version_status";
  DROP TYPE "public"."enum_false_friends_lifecycle_status";
  DROP TYPE "public"."enum_false_friends_status";
  DROP TYPE "public"."enum__false_friends_v_version_lifecycle_status";
  DROP TYPE "public"."enum__false_friends_v_version_status";`)
}
