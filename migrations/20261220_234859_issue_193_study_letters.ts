import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_exam_study_letters_topic" AS ENUM('aemter', 'arbeit', 'arbeitssuche', 'ausbildung', 'banken', 'einkaufen', 'freizeit', 'gesundheit', 'kinder', 'medien', 'mobilitaet', 'person', 'unterricht', 'wohnen');
  CREATE TYPE "public"."enum_exam_study_letters_register" AS ENUM('formal', 'semi-formal', 'informal');
  CREATE TYPE "public"."enum_exam_study_letters_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_exam_study_letters_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__exam_study_letters_v_version_topic" AS ENUM('aemter', 'arbeit', 'arbeitssuche', 'ausbildung', 'banken', 'einkaufen', 'freizeit', 'gesundheit', 'kinder', 'medien', 'mobilitaet', 'person', 'unterricht', 'wohnen');
  CREATE TYPE "public"."enum__exam_study_letters_v_version_register" AS ENUM('formal', 'semi-formal', 'informal');
  CREATE TYPE "public"."enum__exam_study_letters_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__exam_study_letters_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_exam_strategy_pages_part" AS ENUM('hoeren-1', 'hoeren-2', 'hoeren-3', 'hoeren-4', 'lesen-1', 'lesen-2', 'lesen-3', 'lesen-4', 'lesen-5', 'schreiben', 'sprechen-1', 'sprechen-2', 'sprechen-3');
  CREATE TYPE "public"."enum_exam_strategy_pages_language" AS ENUM('en', 'de');
  CREATE TYPE "public"."enum_exam_strategy_pages_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_exam_strategy_pages_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__exam_strategy_pages_v_version_part" AS ENUM('hoeren-1', 'hoeren-2', 'hoeren-3', 'hoeren-4', 'lesen-1', 'lesen-2', 'lesen-3', 'lesen-4', 'lesen-5', 'schreiben', 'sprechen-1', 'sprechen-2', 'sprechen-3');
  CREATE TYPE "public"."enum__exam_strategy_pages_v_version_language" AS ENUM('en', 'de');
  CREATE TYPE "public"."enum__exam_strategy_pages_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__exam_strategy_pages_v_version_status" AS ENUM('draft', 'published');
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'exam-study-letters' BEFORE 'exam-list-entries';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'exam-strategy-pages' BEFORE 'exam-list-entries';
  CREATE TABLE "exam_study_letters_points" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"text" varchar
  );
  
  CREATE TABLE "exam_study_letters" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"topic" "enum_exam_study_letters_topic",
  	"register" "enum_exam_study_letters_register",
  	"order" numeric,
  	"situation" varchar,
  	"greeting" jsonb,
  	"opening" jsonb,
  	"sections" jsonb,
  	"closing" jsonb,
  	"sign_off" jsonb,
  	"signature" varchar,
  	"criteria" jsonb,
  	"phrase_table" jsonb,
  	"lifecycle_status" "enum_exam_study_letters_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_exam_study_letters_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_exam_study_letters_v_version_points" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"text" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_exam_study_letters_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_title" varchar,
  	"version_topic" "enum__exam_study_letters_v_version_topic",
  	"version_register" "enum__exam_study_letters_v_version_register",
  	"version_order" numeric,
  	"version_situation" varchar,
  	"version_greeting" jsonb,
  	"version_opening" jsonb,
  	"version_sections" jsonb,
  	"version_closing" jsonb,
  	"version_sign_off" jsonb,
  	"version_signature" varchar,
  	"version_criteria" jsonb,
  	"version_phrase_table" jsonb,
  	"version_lifecycle_status" "enum__exam_study_letters_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__exam_study_letters_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "exam_strategy_pages" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"part" "enum_exam_strategy_pages_part",
  	"language" "enum_exam_strategy_pages_language",
  	"body" varchar,
  	"lifecycle_status" "enum_exam_strategy_pages_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_exam_strategy_pages_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_exam_strategy_pages_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_title" varchar,
  	"version_part" "enum__exam_strategy_pages_v_version_part",
  	"version_language" "enum__exam_strategy_pages_v_version_language",
  	"version_body" varchar,
  	"version_lifecycle_status" "enum__exam_strategy_pages_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__exam_strategy_pages_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "exam_study_letters_id" integer;
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "exam_strategy_pages_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_study_letters_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_strategy_pages_id" integer;
  ALTER TABLE "exam_study_letters_points" ADD CONSTRAINT "exam_study_letters_points_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."exam_study_letters"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_exam_study_letters_v_version_points" ADD CONSTRAINT "_exam_study_letters_v_version_points_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_exam_study_letters_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_exam_study_letters_v" ADD CONSTRAINT "_exam_study_letters_v_parent_id_exam_study_letters_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."exam_study_letters"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_exam_strategy_pages_v" ADD CONSTRAINT "_exam_strategy_pages_v_parent_id_exam_strategy_pages_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."exam_strategy_pages"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "exam_study_letters_points_order_idx" ON "exam_study_letters_points" USING btree ("_order");
  CREATE INDEX "exam_study_letters_points_parent_id_idx" ON "exam_study_letters_points" USING btree ("_parent_id");
  CREATE INDEX "exam_study_letters_order_idx" ON "exam_study_letters" USING btree ("order");
  CREATE INDEX "exam_study_letters_lifecycle_status_idx" ON "exam_study_letters" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "exam_study_letters_import_key_idx" ON "exam_study_letters" USING btree ("import_key");
  CREATE INDEX "exam_study_letters_edited_idx" ON "exam_study_letters" USING btree ("edited");
  CREATE INDEX "exam_study_letters_open_import_conflict_idx" ON "exam_study_letters" USING btree ("open_import_conflict");
  CREATE INDEX "exam_study_letters_updated_at_idx" ON "exam_study_letters" USING btree ("updated_at");
  CREATE INDEX "exam_study_letters_created_at_idx" ON "exam_study_letters" USING btree ("created_at");
  CREATE INDEX "exam_study_letters__status_idx" ON "exam_study_letters" USING btree ("_status");
  CREATE INDEX "_exam_study_letters_v_version_points_order_idx" ON "_exam_study_letters_v_version_points" USING btree ("_order");
  CREATE INDEX "_exam_study_letters_v_version_points_parent_id_idx" ON "_exam_study_letters_v_version_points" USING btree ("_parent_id");
  CREATE INDEX "_exam_study_letters_v_parent_idx" ON "_exam_study_letters_v" USING btree ("parent_id");
  CREATE INDEX "_exam_study_letters_v_version_version_order_idx" ON "_exam_study_letters_v" USING btree ("version_order");
  CREATE INDEX "_exam_study_letters_v_version_version_lifecycle_status_idx" ON "_exam_study_letters_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_exam_study_letters_v_version_version_import_key_idx" ON "_exam_study_letters_v" USING btree ("version_import_key");
  CREATE INDEX "_exam_study_letters_v_version_version_edited_idx" ON "_exam_study_letters_v" USING btree ("version_edited");
  CREATE INDEX "_exam_study_letters_v_version_version_open_import_confli_idx" ON "_exam_study_letters_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_exam_study_letters_v_version_version_updated_at_idx" ON "_exam_study_letters_v" USING btree ("version_updated_at");
  CREATE INDEX "_exam_study_letters_v_version_version_created_at_idx" ON "_exam_study_letters_v" USING btree ("version_created_at");
  CREATE INDEX "_exam_study_letters_v_version_version__status_idx" ON "_exam_study_letters_v" USING btree ("version__status");
  CREATE INDEX "_exam_study_letters_v_created_at_idx" ON "_exam_study_letters_v" USING btree ("created_at");
  CREATE INDEX "_exam_study_letters_v_updated_at_idx" ON "_exam_study_letters_v" USING btree ("updated_at");
  CREATE INDEX "_exam_study_letters_v_latest_idx" ON "_exam_study_letters_v" USING btree ("latest");
  CREATE INDEX "exam_strategy_pages_part_idx" ON "exam_strategy_pages" USING btree ("part");
  CREATE INDEX "exam_strategy_pages_lifecycle_status_idx" ON "exam_strategy_pages" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "exam_strategy_pages_import_key_idx" ON "exam_strategy_pages" USING btree ("import_key");
  CREATE INDEX "exam_strategy_pages_edited_idx" ON "exam_strategy_pages" USING btree ("edited");
  CREATE INDEX "exam_strategy_pages_open_import_conflict_idx" ON "exam_strategy_pages" USING btree ("open_import_conflict");
  CREATE INDEX "exam_strategy_pages_updated_at_idx" ON "exam_strategy_pages" USING btree ("updated_at");
  CREATE INDEX "exam_strategy_pages_created_at_idx" ON "exam_strategy_pages" USING btree ("created_at");
  CREATE INDEX "exam_strategy_pages__status_idx" ON "exam_strategy_pages" USING btree ("_status");
  CREATE INDEX "_exam_strategy_pages_v_parent_idx" ON "_exam_strategy_pages_v" USING btree ("parent_id");
  CREATE INDEX "_exam_strategy_pages_v_version_version_part_idx" ON "_exam_strategy_pages_v" USING btree ("version_part");
  CREATE INDEX "_exam_strategy_pages_v_version_version_lifecycle_status_idx" ON "_exam_strategy_pages_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_exam_strategy_pages_v_version_version_import_key_idx" ON "_exam_strategy_pages_v" USING btree ("version_import_key");
  CREATE INDEX "_exam_strategy_pages_v_version_version_edited_idx" ON "_exam_strategy_pages_v" USING btree ("version_edited");
  CREATE INDEX "_exam_strategy_pages_v_version_version_open_import_confl_idx" ON "_exam_strategy_pages_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_exam_strategy_pages_v_version_version_updated_at_idx" ON "_exam_strategy_pages_v" USING btree ("version_updated_at");
  CREATE INDEX "_exam_strategy_pages_v_version_version_created_at_idx" ON "_exam_strategy_pages_v" USING btree ("version_created_at");
  CREATE INDEX "_exam_strategy_pages_v_version_version__status_idx" ON "_exam_strategy_pages_v" USING btree ("version__status");
  CREATE INDEX "_exam_strategy_pages_v_created_at_idx" ON "_exam_strategy_pages_v" USING btree ("created_at");
  CREATE INDEX "_exam_strategy_pages_v_updated_at_idx" ON "_exam_strategy_pages_v" USING btree ("updated_at");
  CREATE INDEX "_exam_strategy_pages_v_latest_idx" ON "_exam_strategy_pages_v" USING btree ("latest");
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_exam_study_letters_fk" FOREIGN KEY ("exam_study_letters_id") REFERENCES "public"."exam_study_letters"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_exam_strategy_pages_fk" FOREIGN KEY ("exam_strategy_pages_id") REFERENCES "public"."exam_strategy_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_study_letters_fk" FOREIGN KEY ("exam_study_letters_id") REFERENCES "public"."exam_study_letters"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_strategy_pages_fk" FOREIGN KEY ("exam_strategy_pages_id") REFERENCES "public"."exam_strategy_pages"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "import_conflicts_rels_exam_study_letters_id_idx" ON "import_conflicts_rels" USING btree ("exam_study_letters_id");
  CREATE INDEX "import_conflicts_rels_exam_strategy_pages_id_idx" ON "import_conflicts_rels" USING btree ("exam_strategy_pages_id");
  CREATE INDEX "payload_locked_documents_rels_exam_study_letters_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_study_letters_id");
  CREATE INDEX "payload_locked_documents_rels_exam_strategy_pages_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_strategy_pages_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "import_conflicts" WHERE "collection"::text IN ('exam-study-letters', 'exam-strategy-pages');
   ALTER TABLE "exam_study_letters_points" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "exam_study_letters" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_exam_study_letters_v_version_points" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_exam_study_letters_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "exam_strategy_pages" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_exam_strategy_pages_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "exam_study_letters_points" CASCADE;
  DROP TABLE "exam_study_letters" CASCADE;
  DROP TABLE "_exam_study_letters_v_version_points" CASCADE;
  DROP TABLE "_exam_study_letters_v" CASCADE;
  DROP TABLE "exam_strategy_pages" CASCADE;
  DROP TABLE "_exam_strategy_pages_v" CASCADE;
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT IF EXISTS "import_conflicts_rels_exam_study_letters_fk";
  
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT IF EXISTS "import_conflicts_rels_exam_strategy_pages_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_exam_study_letters_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_exam_strategy_pages_fk";
  
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('gender-rules', 'topic-tags', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'grammar-mistakes', 'learner-errors', 'false-friends', 'examples', 'reading-pool', 'graded-input-links', 'phrases', 'sources', 'exam-tasks', 'exam-forms', 'exam-phrases', 'exam-list-entries', 'lid-questions', 'cefr-milestones');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "import_conflicts_rels_exam_study_letters_id_idx";
  DROP INDEX "import_conflicts_rels_exam_strategy_pages_id_idx";
  DROP INDEX "payload_locked_documents_rels_exam_study_letters_id_idx";
  DROP INDEX "payload_locked_documents_rels_exam_strategy_pages_id_idx";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "exam_study_letters_id";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "exam_strategy_pages_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_study_letters_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_strategy_pages_id";
  DROP TYPE "public"."enum_exam_study_letters_topic";
  DROP TYPE "public"."enum_exam_study_letters_register";
  DROP TYPE "public"."enum_exam_study_letters_lifecycle_status";
  DROP TYPE "public"."enum_exam_study_letters_status";
  DROP TYPE "public"."enum__exam_study_letters_v_version_topic";
  DROP TYPE "public"."enum__exam_study_letters_v_version_register";
  DROP TYPE "public"."enum__exam_study_letters_v_version_lifecycle_status";
  DROP TYPE "public"."enum__exam_study_letters_v_version_status";
  DROP TYPE "public"."enum_exam_strategy_pages_part";
  DROP TYPE "public"."enum_exam_strategy_pages_language";
  DROP TYPE "public"."enum_exam_strategy_pages_lifecycle_status";
  DROP TYPE "public"."enum_exam_strategy_pages_status";
  DROP TYPE "public"."enum__exam_strategy_pages_v_version_part";
  DROP TYPE "public"."enum__exam_strategy_pages_v_version_language";
  DROP TYPE "public"."enum__exam_strategy_pages_v_version_lifecycle_status";
  DROP TYPE "public"."enum__exam_strategy_pages_v_version_status";`)
}
