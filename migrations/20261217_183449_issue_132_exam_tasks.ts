import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_exam_tasks_transcript_speakers_age_group" AS ENUM('child', 'teenager', 'adult', 'senior');
  CREATE TYPE "public"."enum_exam_tasks_transcript_speakers_gender" AS ENUM('female', 'male');
  CREATE TYPE "public"."enum_exam_tasks_items_type" AS ENUM('choice', 'true-false', 'match');
  CREATE TYPE "public"."enum_exam_tasks_items_answer" AS ENUM('a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'x', 'richtig', 'falsch');
  CREATE TYPE "public"."enum_exam_tasks_script_stage" AS ENUM('1A', '1B', '2A', '2B', '3');
  CREATE TYPE "public"."enum_exam_tasks_script_role" AS ENUM('examiner', 'partner');
  CREATE TYPE "public"."enum_exam_tasks_part" AS ENUM('hoeren-1', 'hoeren-2', 'hoeren-3', 'hoeren-4', 'lesen-1', 'lesen-2', 'lesen-3', 'lesen-4', 'lesen-5', 'schreiben', 'sprechen-1', 'sprechen-2', 'sprechen-3');
  CREATE TYPE "public"."enum_exam_tasks_topic" AS ENUM('aemter', 'arbeit', 'arbeitssuche', 'ausbildung', 'banken', 'einkaufen', 'freizeit', 'gesundheit', 'kinder', 'medien', 'mobilitaet', 'person', 'unterricht', 'wohnen');
  CREATE TYPE "public"."enum_exam_tasks_level" AS ENUM('A2', 'B1');
  CREATE TYPE "public"."enum_exam_tasks_example_answer" AS ENUM('a', 'b', 'c', 'd', 'e', 'f');
  CREATE TYPE "public"."enum_exam_tasks_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_exam_tasks_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__exam_tasks_v_version_transcript_speakers_age_group" AS ENUM('child', 'teenager', 'adult', 'senior');
  CREATE TYPE "public"."enum__exam_tasks_v_version_transcript_speakers_gender" AS ENUM('female', 'male');
  CREATE TYPE "public"."enum__exam_tasks_v_version_items_type" AS ENUM('choice', 'true-false', 'match');
  CREATE TYPE "public"."enum__exam_tasks_v_version_items_answer" AS ENUM('a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'x', 'richtig', 'falsch');
  CREATE TYPE "public"."enum__exam_tasks_v_version_script_stage" AS ENUM('1A', '1B', '2A', '2B', '3');
  CREATE TYPE "public"."enum__exam_tasks_v_version_script_role" AS ENUM('examiner', 'partner');
  CREATE TYPE "public"."enum__exam_tasks_v_version_part" AS ENUM('hoeren-1', 'hoeren-2', 'hoeren-3', 'hoeren-4', 'lesen-1', 'lesen-2', 'lesen-3', 'lesen-4', 'lesen-5', 'schreiben', 'sprechen-1', 'sprechen-2', 'sprechen-3');
  CREATE TYPE "public"."enum__exam_tasks_v_version_topic" AS ENUM('aemter', 'arbeit', 'arbeitssuche', 'ausbildung', 'banken', 'einkaufen', 'freizeit', 'gesundheit', 'kinder', 'medien', 'mobilitaet', 'person', 'unterricht', 'wohnen');
  CREATE TYPE "public"."enum__exam_tasks_v_version_level" AS ENUM('A2', 'B1');
  CREATE TYPE "public"."enum__exam_tasks_v_version_example_answer" AS ENUM('a', 'b', 'c', 'd', 'e', 'f');
  CREATE TYPE "public"."enum__exam_tasks_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__exam_tasks_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_exam_forms_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_exam_forms_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__exam_forms_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__exam_forms_v_version_status" AS ENUM('draft', 'published');
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'exam-tasks' BEFORE 'cefr-milestones';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'exam-forms' BEFORE 'cefr-milestones';
  CREATE TABLE "exam_tasks_transcript_speakers" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"key" varchar,
  	"name" varchar,
  	"age_group" "enum_exam_tasks_transcript_speakers_age_group",
  	"gender" "enum_exam_tasks_transcript_speakers_gender"
  );
  
  CREATE TABLE "exam_tasks_transcript_turns" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"speaker" varchar,
  	"text" varchar
  );
  
  CREATE TABLE "exam_tasks_reading_texts" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"heading" varchar,
  	"body" varchar
  );
  
  CREATE TABLE "exam_tasks_statements" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"text" varchar
  );
  
  CREATE TABLE "exam_tasks_points" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"text" varchar
  );
  
  CREATE TABLE "exam_tasks_items_options" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"text" varchar
  );
  
  CREATE TABLE "exam_tasks_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"type" "enum_exam_tasks_items_type",
  	"answer" "enum_exam_tasks_items_answer",
  	"prompt" varchar,
  	"speaker" varchar,
  	"explanation_english" varchar,
  	"explanation_german" varchar
  );
  
  CREATE TABLE "exam_tasks_script" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"stage" "enum_exam_tasks_script_stage",
  	"role" "enum_exam_tasks_script_role",
  	"text" varchar
  );
  
  CREATE TABLE "exam_tasks" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"part" "enum_exam_tasks_part",
  	"topic" "enum_exam_tasks_topic",
  	"level" "enum_exam_tasks_level",
  	"pool" varchar DEFAULT 'practice',
  	"situation" varchar,
  	"transcript_place" varchar,
  	"example_speaker" varchar,
  	"example_answer" "enum_exam_tasks_example_answer",
  	"photo_id" integer,
  	"model_answer" varchar,
  	"explanation_english" varchar,
  	"explanation_german" varchar,
  	"lifecycle_status" "enum_exam_tasks_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_exam_tasks_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_exam_tasks_v_version_transcript_speakers" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar,
  	"name" varchar,
  	"age_group" "enum__exam_tasks_v_version_transcript_speakers_age_group",
  	"gender" "enum__exam_tasks_v_version_transcript_speakers_gender",
  	"_uuid" varchar
  );
  
  CREATE TABLE "_exam_tasks_v_version_transcript_turns" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"speaker" varchar,
  	"text" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "__exam_tasks_v_version_reading_texts_v" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"heading" varchar,
  	"body" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_exam_tasks_v_version_statements" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"text" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_exam_tasks_v_version_points" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"text" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_exam_tasks_v_version_items_options" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"text" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_exam_tasks_v_version_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"type" "enum__exam_tasks_v_version_items_type",
  	"answer" "enum__exam_tasks_v_version_items_answer",
  	"prompt" varchar,
  	"speaker" varchar,
  	"explanation_english" varchar,
  	"explanation_german" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_exam_tasks_v_version_script" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"stage" "enum__exam_tasks_v_version_script_stage",
  	"role" "enum__exam_tasks_v_version_script_role",
  	"text" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_exam_tasks_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_title" varchar,
  	"version_part" "enum__exam_tasks_v_version_part",
  	"version_topic" "enum__exam_tasks_v_version_topic",
  	"version_level" "enum__exam_tasks_v_version_level",
  	"version_pool" varchar DEFAULT 'practice',
  	"version_situation" varchar,
  	"version_transcript_place" varchar,
  	"version_example_speaker" varchar,
  	"version_example_answer" "enum__exam_tasks_v_version_example_answer",
  	"version_photo_id" integer,
  	"version_model_answer" varchar,
  	"version_explanation_english" varchar,
  	"version_explanation_german" varchar,
  	"version_lifecycle_status" "enum__exam_tasks_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__exam_tasks_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "exam_forms" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"number" numeric,
  	"lifecycle_status" "enum_exam_forms_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_exam_forms_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "exam_forms_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"exam_tasks_id" integer
  );
  
  CREATE TABLE "_exam_forms_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_title" varchar,
  	"version_number" numeric,
  	"version_lifecycle_status" "enum__exam_forms_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__exam_forms_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "_exam_forms_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"exam_tasks_id" integer
  );
  
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "exam_tasks_id" integer;
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "exam_forms_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_tasks_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_forms_id" integer;
  ALTER TABLE "exam_tasks_transcript_speakers" ADD CONSTRAINT "exam_tasks_transcript_speakers_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."exam_tasks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "exam_tasks_transcript_turns" ADD CONSTRAINT "exam_tasks_transcript_turns_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."exam_tasks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "exam_tasks_reading_texts" ADD CONSTRAINT "exam_tasks_reading_texts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."exam_tasks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "exam_tasks_statements" ADD CONSTRAINT "exam_tasks_statements_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."exam_tasks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "exam_tasks_points" ADD CONSTRAINT "exam_tasks_points_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."exam_tasks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "exam_tasks_items_options" ADD CONSTRAINT "exam_tasks_items_options_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."exam_tasks_items"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "exam_tasks_items" ADD CONSTRAINT "exam_tasks_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."exam_tasks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "exam_tasks_script" ADD CONSTRAINT "exam_tasks_script_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."exam_tasks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "exam_tasks" ADD CONSTRAINT "exam_tasks_photo_id_media_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_exam_tasks_v_version_transcript_speakers" ADD CONSTRAINT "_exam_tasks_v_version_transcript_speakers_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_exam_tasks_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_exam_tasks_v_version_transcript_turns" ADD CONSTRAINT "_exam_tasks_v_version_transcript_turns_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_exam_tasks_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "__exam_tasks_v_version_reading_texts_v" ADD CONSTRAINT "__exam_tasks_v_version_reading_texts_v_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_exam_tasks_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_exam_tasks_v_version_statements" ADD CONSTRAINT "_exam_tasks_v_version_statements_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_exam_tasks_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_exam_tasks_v_version_points" ADD CONSTRAINT "_exam_tasks_v_version_points_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_exam_tasks_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_exam_tasks_v_version_items_options" ADD CONSTRAINT "_exam_tasks_v_version_items_options_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_exam_tasks_v_version_items"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_exam_tasks_v_version_items" ADD CONSTRAINT "_exam_tasks_v_version_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_exam_tasks_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_exam_tasks_v_version_script" ADD CONSTRAINT "_exam_tasks_v_version_script_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_exam_tasks_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_exam_tasks_v" ADD CONSTRAINT "_exam_tasks_v_parent_id_exam_tasks_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."exam_tasks"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_exam_tasks_v" ADD CONSTRAINT "_exam_tasks_v_version_photo_id_media_id_fk" FOREIGN KEY ("version_photo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "exam_forms_rels" ADD CONSTRAINT "exam_forms_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."exam_forms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "exam_forms_rels" ADD CONSTRAINT "exam_forms_rels_exam_tasks_fk" FOREIGN KEY ("exam_tasks_id") REFERENCES "public"."exam_tasks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_exam_forms_v" ADD CONSTRAINT "_exam_forms_v_parent_id_exam_forms_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."exam_forms"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_exam_forms_v_rels" ADD CONSTRAINT "_exam_forms_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_exam_forms_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_exam_forms_v_rels" ADD CONSTRAINT "_exam_forms_v_rels_exam_tasks_fk" FOREIGN KEY ("exam_tasks_id") REFERENCES "public"."exam_tasks"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "exam_tasks_transcript_speakers_order_idx" ON "exam_tasks_transcript_speakers" USING btree ("_order");
  CREATE INDEX "exam_tasks_transcript_speakers_parent_id_idx" ON "exam_tasks_transcript_speakers" USING btree ("_parent_id");
  CREATE INDEX "exam_tasks_transcript_turns_order_idx" ON "exam_tasks_transcript_turns" USING btree ("_order");
  CREATE INDEX "exam_tasks_transcript_turns_parent_id_idx" ON "exam_tasks_transcript_turns" USING btree ("_parent_id");
  CREATE INDEX "exam_tasks_reading_texts_order_idx" ON "exam_tasks_reading_texts" USING btree ("_order");
  CREATE INDEX "exam_tasks_reading_texts_parent_id_idx" ON "exam_tasks_reading_texts" USING btree ("_parent_id");
  CREATE INDEX "exam_tasks_statements_order_idx" ON "exam_tasks_statements" USING btree ("_order");
  CREATE INDEX "exam_tasks_statements_parent_id_idx" ON "exam_tasks_statements" USING btree ("_parent_id");
  CREATE INDEX "exam_tasks_points_order_idx" ON "exam_tasks_points" USING btree ("_order");
  CREATE INDEX "exam_tasks_points_parent_id_idx" ON "exam_tasks_points" USING btree ("_parent_id");
  CREATE INDEX "exam_tasks_items_options_order_idx" ON "exam_tasks_items_options" USING btree ("_order");
  CREATE INDEX "exam_tasks_items_options_parent_id_idx" ON "exam_tasks_items_options" USING btree ("_parent_id");
  CREATE INDEX "exam_tasks_items_order_idx" ON "exam_tasks_items" USING btree ("_order");
  CREATE INDEX "exam_tasks_items_parent_id_idx" ON "exam_tasks_items" USING btree ("_parent_id");
  CREATE INDEX "exam_tasks_script_order_idx" ON "exam_tasks_script" USING btree ("_order");
  CREATE INDEX "exam_tasks_script_parent_id_idx" ON "exam_tasks_script" USING btree ("_parent_id");
  CREATE INDEX "exam_tasks_part_idx" ON "exam_tasks" USING btree ("part");
  CREATE INDEX "exam_tasks_topic_idx" ON "exam_tasks" USING btree ("topic");
  CREATE INDEX "exam_tasks_pool_idx" ON "exam_tasks" USING btree ("pool");
  CREATE INDEX "exam_tasks_photo_idx" ON "exam_tasks" USING btree ("photo_id");
  CREATE INDEX "exam_tasks_lifecycle_status_idx" ON "exam_tasks" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "exam_tasks_import_key_idx" ON "exam_tasks" USING btree ("import_key");
  CREATE INDEX "exam_tasks_edited_idx" ON "exam_tasks" USING btree ("edited");
  CREATE INDEX "exam_tasks_open_import_conflict_idx" ON "exam_tasks" USING btree ("open_import_conflict");
  CREATE INDEX "exam_tasks_updated_at_idx" ON "exam_tasks" USING btree ("updated_at");
  CREATE INDEX "exam_tasks_created_at_idx" ON "exam_tasks" USING btree ("created_at");
  CREATE INDEX "exam_tasks__status_idx" ON "exam_tasks" USING btree ("_status");
  CREATE INDEX "_exam_tasks_v_version_transcript_speakers_order_idx" ON "_exam_tasks_v_version_transcript_speakers" USING btree ("_order");
  CREATE INDEX "_exam_tasks_v_version_transcript_speakers_parent_id_idx" ON "_exam_tasks_v_version_transcript_speakers" USING btree ("_parent_id");
  CREATE INDEX "_exam_tasks_v_version_transcript_turns_order_idx" ON "_exam_tasks_v_version_transcript_turns" USING btree ("_order");
  CREATE INDEX "_exam_tasks_v_version_transcript_turns_parent_id_idx" ON "_exam_tasks_v_version_transcript_turns" USING btree ("_parent_id");
  CREATE INDEX "__exam_tasks_v_version_reading_texts_v_order_idx" ON "__exam_tasks_v_version_reading_texts_v" USING btree ("_order");
  CREATE INDEX "__exam_tasks_v_version_reading_texts_v_parent_id_idx" ON "__exam_tasks_v_version_reading_texts_v" USING btree ("_parent_id");
  CREATE INDEX "_exam_tasks_v_version_statements_order_idx" ON "_exam_tasks_v_version_statements" USING btree ("_order");
  CREATE INDEX "_exam_tasks_v_version_statements_parent_id_idx" ON "_exam_tasks_v_version_statements" USING btree ("_parent_id");
  CREATE INDEX "_exam_tasks_v_version_points_order_idx" ON "_exam_tasks_v_version_points" USING btree ("_order");
  CREATE INDEX "_exam_tasks_v_version_points_parent_id_idx" ON "_exam_tasks_v_version_points" USING btree ("_parent_id");
  CREATE INDEX "_exam_tasks_v_version_items_options_order_idx" ON "_exam_tasks_v_version_items_options" USING btree ("_order");
  CREATE INDEX "_exam_tasks_v_version_items_options_parent_id_idx" ON "_exam_tasks_v_version_items_options" USING btree ("_parent_id");
  CREATE INDEX "_exam_tasks_v_version_items_order_idx" ON "_exam_tasks_v_version_items" USING btree ("_order");
  CREATE INDEX "_exam_tasks_v_version_items_parent_id_idx" ON "_exam_tasks_v_version_items" USING btree ("_parent_id");
  CREATE INDEX "_exam_tasks_v_version_script_order_idx" ON "_exam_tasks_v_version_script" USING btree ("_order");
  CREATE INDEX "_exam_tasks_v_version_script_parent_id_idx" ON "_exam_tasks_v_version_script" USING btree ("_parent_id");
  CREATE INDEX "_exam_tasks_v_parent_idx" ON "_exam_tasks_v" USING btree ("parent_id");
  CREATE INDEX "_exam_tasks_v_version_version_part_idx" ON "_exam_tasks_v" USING btree ("version_part");
  CREATE INDEX "_exam_tasks_v_version_version_topic_idx" ON "_exam_tasks_v" USING btree ("version_topic");
  CREATE INDEX "_exam_tasks_v_version_version_pool_idx" ON "_exam_tasks_v" USING btree ("version_pool");
  CREATE INDEX "_exam_tasks_v_version_version_photo_idx" ON "_exam_tasks_v" USING btree ("version_photo_id");
  CREATE INDEX "_exam_tasks_v_version_version_lifecycle_status_idx" ON "_exam_tasks_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_exam_tasks_v_version_version_import_key_idx" ON "_exam_tasks_v" USING btree ("version_import_key");
  CREATE INDEX "_exam_tasks_v_version_version_edited_idx" ON "_exam_tasks_v" USING btree ("version_edited");
  CREATE INDEX "_exam_tasks_v_version_version_open_import_conflict_idx" ON "_exam_tasks_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_exam_tasks_v_version_version_updated_at_idx" ON "_exam_tasks_v" USING btree ("version_updated_at");
  CREATE INDEX "_exam_tasks_v_version_version_created_at_idx" ON "_exam_tasks_v" USING btree ("version_created_at");
  CREATE INDEX "_exam_tasks_v_version_version__status_idx" ON "_exam_tasks_v" USING btree ("version__status");
  CREATE INDEX "_exam_tasks_v_created_at_idx" ON "_exam_tasks_v" USING btree ("created_at");
  CREATE INDEX "_exam_tasks_v_updated_at_idx" ON "_exam_tasks_v" USING btree ("updated_at");
  CREATE INDEX "_exam_tasks_v_latest_idx" ON "_exam_tasks_v" USING btree ("latest");
  CREATE INDEX "exam_forms_number_idx" ON "exam_forms" USING btree ("number");
  CREATE INDEX "exam_forms_lifecycle_status_idx" ON "exam_forms" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "exam_forms_import_key_idx" ON "exam_forms" USING btree ("import_key");
  CREATE INDEX "exam_forms_edited_idx" ON "exam_forms" USING btree ("edited");
  CREATE INDEX "exam_forms_open_import_conflict_idx" ON "exam_forms" USING btree ("open_import_conflict");
  CREATE INDEX "exam_forms_updated_at_idx" ON "exam_forms" USING btree ("updated_at");
  CREATE INDEX "exam_forms_created_at_idx" ON "exam_forms" USING btree ("created_at");
  CREATE INDEX "exam_forms__status_idx" ON "exam_forms" USING btree ("_status");
  CREATE INDEX "exam_forms_rels_order_idx" ON "exam_forms_rels" USING btree ("order");
  CREATE INDEX "exam_forms_rels_parent_idx" ON "exam_forms_rels" USING btree ("parent_id");
  CREATE INDEX "exam_forms_rels_path_idx" ON "exam_forms_rels" USING btree ("path");
  CREATE INDEX "exam_forms_rels_exam_tasks_id_idx" ON "exam_forms_rels" USING btree ("exam_tasks_id");
  CREATE INDEX "_exam_forms_v_parent_idx" ON "_exam_forms_v" USING btree ("parent_id");
  CREATE INDEX "_exam_forms_v_version_version_number_idx" ON "_exam_forms_v" USING btree ("version_number");
  CREATE INDEX "_exam_forms_v_version_version_lifecycle_status_idx" ON "_exam_forms_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_exam_forms_v_version_version_import_key_idx" ON "_exam_forms_v" USING btree ("version_import_key");
  CREATE INDEX "_exam_forms_v_version_version_edited_idx" ON "_exam_forms_v" USING btree ("version_edited");
  CREATE INDEX "_exam_forms_v_version_version_open_import_conflict_idx" ON "_exam_forms_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_exam_forms_v_version_version_updated_at_idx" ON "_exam_forms_v" USING btree ("version_updated_at");
  CREATE INDEX "_exam_forms_v_version_version_created_at_idx" ON "_exam_forms_v" USING btree ("version_created_at");
  CREATE INDEX "_exam_forms_v_version_version__status_idx" ON "_exam_forms_v" USING btree ("version__status");
  CREATE INDEX "_exam_forms_v_created_at_idx" ON "_exam_forms_v" USING btree ("created_at");
  CREATE INDEX "_exam_forms_v_updated_at_idx" ON "_exam_forms_v" USING btree ("updated_at");
  CREATE INDEX "_exam_forms_v_latest_idx" ON "_exam_forms_v" USING btree ("latest");
  CREATE INDEX "_exam_forms_v_rels_order_idx" ON "_exam_forms_v_rels" USING btree ("order");
  CREATE INDEX "_exam_forms_v_rels_parent_idx" ON "_exam_forms_v_rels" USING btree ("parent_id");
  CREATE INDEX "_exam_forms_v_rels_path_idx" ON "_exam_forms_v_rels" USING btree ("path");
  CREATE INDEX "_exam_forms_v_rels_exam_tasks_id_idx" ON "_exam_forms_v_rels" USING btree ("exam_tasks_id");
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_exam_tasks_fk" FOREIGN KEY ("exam_tasks_id") REFERENCES "public"."exam_tasks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_exam_forms_fk" FOREIGN KEY ("exam_forms_id") REFERENCES "public"."exam_forms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_tasks_fk" FOREIGN KEY ("exam_tasks_id") REFERENCES "public"."exam_tasks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_forms_fk" FOREIGN KEY ("exam_forms_id") REFERENCES "public"."exam_forms"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "import_conflicts_rels_exam_tasks_id_idx" ON "import_conflicts_rels" USING btree ("exam_tasks_id");
  CREATE INDEX "import_conflicts_rels_exam_forms_id_idx" ON "import_conflicts_rels" USING btree ("exam_forms_id");
  CREATE INDEX "payload_locked_documents_rels_exam_tasks_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_tasks_id");
  CREATE INDEX "payload_locked_documents_rels_exam_forms_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_forms_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "import_conflicts" WHERE "collection" IN ('exam-tasks', 'exam-forms');
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT "import_conflicts_rels_exam_tasks_fk";
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT "import_conflicts_rels_exam_forms_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exam_tasks_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exam_forms_fk";
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('gender-rules', 'topic-tags', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'grammar-mistakes', 'learner-errors', 'false-friends', 'examples', 'reading-pool', 'graded-input-links', 'phrases', 'sources', 'cefr-milestones');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "import_conflicts_rels_exam_tasks_id_idx";
  DROP INDEX "import_conflicts_rels_exam_forms_id_idx";
  DROP INDEX "payload_locked_documents_rels_exam_tasks_id_idx";
  DROP INDEX "payload_locked_documents_rels_exam_forms_id_idx";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "exam_tasks_id";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "exam_forms_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_tasks_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_forms_id";
  DROP TABLE "exam_tasks_transcript_speakers" CASCADE;
  DROP TABLE "exam_tasks_transcript_turns" CASCADE;
  DROP TABLE "exam_tasks_reading_texts" CASCADE;
  DROP TABLE "exam_tasks_statements" CASCADE;
  DROP TABLE "exam_tasks_points" CASCADE;
  DROP TABLE "exam_tasks_items_options" CASCADE;
  DROP TABLE "exam_tasks_items" CASCADE;
  DROP TABLE "exam_tasks_script" CASCADE;
  DROP TABLE "exam_tasks" CASCADE;
  DROP TABLE "_exam_tasks_v_version_transcript_speakers" CASCADE;
  DROP TABLE "_exam_tasks_v_version_transcript_turns" CASCADE;
  DROP TABLE "__exam_tasks_v_version_reading_texts_v" CASCADE;
  DROP TABLE "_exam_tasks_v_version_statements" CASCADE;
  DROP TABLE "_exam_tasks_v_version_points" CASCADE;
  DROP TABLE "_exam_tasks_v_version_items_options" CASCADE;
  DROP TABLE "_exam_tasks_v_version_items" CASCADE;
  DROP TABLE "_exam_tasks_v_version_script" CASCADE;
  DROP TABLE "_exam_tasks_v" CASCADE;
  DROP TABLE "exam_forms" CASCADE;
  DROP TABLE "exam_forms_rels" CASCADE;
  DROP TABLE "_exam_forms_v" CASCADE;
  DROP TABLE "_exam_forms_v_rels" CASCADE;
  DROP TYPE "public"."enum_exam_tasks_transcript_speakers_age_group";
  DROP TYPE "public"."enum_exam_tasks_transcript_speakers_gender";
  DROP TYPE "public"."enum_exam_tasks_items_type";
  DROP TYPE "public"."enum_exam_tasks_items_answer";
  DROP TYPE "public"."enum_exam_tasks_script_stage";
  DROP TYPE "public"."enum_exam_tasks_script_role";
  DROP TYPE "public"."enum_exam_tasks_part";
  DROP TYPE "public"."enum_exam_tasks_topic";
  DROP TYPE "public"."enum_exam_tasks_level";
  DROP TYPE "public"."enum_exam_tasks_example_answer";
  DROP TYPE "public"."enum_exam_tasks_lifecycle_status";
  DROP TYPE "public"."enum_exam_tasks_status";
  DROP TYPE "public"."enum__exam_tasks_v_version_transcript_speakers_age_group";
  DROP TYPE "public"."enum__exam_tasks_v_version_transcript_speakers_gender";
  DROP TYPE "public"."enum__exam_tasks_v_version_items_type";
  DROP TYPE "public"."enum__exam_tasks_v_version_items_answer";
  DROP TYPE "public"."enum__exam_tasks_v_version_script_stage";
  DROP TYPE "public"."enum__exam_tasks_v_version_script_role";
  DROP TYPE "public"."enum__exam_tasks_v_version_part";
  DROP TYPE "public"."enum__exam_tasks_v_version_topic";
  DROP TYPE "public"."enum__exam_tasks_v_version_level";
  DROP TYPE "public"."enum__exam_tasks_v_version_example_answer";
  DROP TYPE "public"."enum__exam_tasks_v_version_lifecycle_status";
  DROP TYPE "public"."enum__exam_tasks_v_version_status";
  DROP TYPE "public"."enum_exam_forms_lifecycle_status";
  DROP TYPE "public"."enum_exam_forms_status";
  DROP TYPE "public"."enum__exam_forms_v_version_lifecycle_status";
  DROP TYPE "public"."enum__exam_forms_v_version_status";`)
}
