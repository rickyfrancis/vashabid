import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_reading_pool_kind" AS ENUM('learner-sentence', 'dictionary-example', 'film-tv-line', 'news-sentence');
  CREATE TYPE "public"."enum_reading_pool_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_reading_pool_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__reading_pool_v_version_kind" AS ENUM('learner-sentence', 'dictionary-example', 'film-tv-line', 'news-sentence');
  CREATE TYPE "public"."enum__reading_pool_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__reading_pool_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_graded_input_links_kinds" AS ENUM('video', 'audio', 'podcast', 'text');
  CREATE TYPE "public"."enum_graded_input_links_cefr_min" AS ENUM('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
  CREATE TYPE "public"."enum_graded_input_links_cefr_max" AS ENUM('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
  CREATE TYPE "public"."enum_graded_input_links_level_by" AS ENUM('publisher', 'estimate');
  CREATE TYPE "public"."enum_graded_input_links_transcript" AS ENUM('full', 'subtitles', 'paid', 'none');
  CREATE TYPE "public"."enum_graded_input_links_account" AS ENUM('none', 'optional');
  CREATE TYPE "public"."enum_graded_input_links_maintained" AS ENUM('active', 'complete');
  CREATE TYPE "public"."enum_graded_input_links_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_graded_input_links_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__graded_input_links_v_version_kinds" AS ENUM('video', 'audio', 'podcast', 'text');
  CREATE TYPE "public"."enum__graded_input_links_v_version_cefr_min" AS ENUM('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
  CREATE TYPE "public"."enum__graded_input_links_v_version_cefr_max" AS ENUM('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
  CREATE TYPE "public"."enum__graded_input_links_v_version_level_by" AS ENUM('publisher', 'estimate');
  CREATE TYPE "public"."enum__graded_input_links_v_version_transcript" AS ENUM('full', 'subtitles', 'paid', 'none');
  CREATE TYPE "public"."enum__graded_input_links_v_version_account" AS ENUM('none', 'optional');
  CREATE TYPE "public"."enum__graded_input_links_v_version_maintained" AS ENUM('active', 'complete');
  CREATE TYPE "public"."enum__graded_input_links_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__graded_input_links_v_version_status" AS ENUM('draft', 'published');
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'reading-pool' BEFORE 'cefr-milestones';
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'graded-input-links' BEFORE 'cefr-milestones';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'reading-pool';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'graded-input-links';
  CREATE TABLE "reading_pool" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"german_sentence" varchar,
  	"english_translation" varchar,
  	"batch" numeric,
  	"order" numeric,
  	"kind" "enum_reading_pool_kind",
  	"recording_url" varchar,
  	"lifecycle_status" "enum_reading_pool_lifecycle_status" DEFAULT 'active',
  	"scores_all_words_max_batch" numeric,
  	"scores_new_words" numeric,
  	"scores_unknown_words" numeric,
  	"token_links" jsonb,
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_reading_pool_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_reading_pool_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_german_sentence" varchar,
  	"version_english_translation" varchar,
  	"version_batch" numeric,
  	"version_order" numeric,
  	"version_kind" "enum__reading_pool_v_version_kind",
  	"version_recording_url" varchar,
  	"version_lifecycle_status" "enum__reading_pool_v_version_lifecycle_status" DEFAULT 'active',
  	"version_scores_all_words_max_batch" numeric,
  	"version_scores_new_words" numeric,
  	"version_scores_unknown_words" numeric,
  	"version_token_links" jsonb,
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__reading_pool_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "graded_input_links_kinds" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_graded_input_links_kinds",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "graded_input_links" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"publisher" varchar,
  	"url" varchar,
  	"description" varchar,
  	"batches_from" numeric,
  	"batches_until" numeric,
  	"cefr_min" "enum_graded_input_links_cefr_min",
  	"cefr_max" "enum_graded_input_links_cefr_max",
  	"level_by" "enum_graded_input_links_level_by",
  	"transcript" "enum_graded_input_links_transcript",
  	"free" boolean DEFAULT true,
  	"account" "enum_graded_input_links_account",
  	"maintained" "enum_graded_input_links_maintained",
  	"license_note" varchar,
  	"terms_url" varchar,
  	"checked_date" timestamp(3) with time zone,
  	"order" numeric,
  	"lifecycle_status" "enum_graded_input_links_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_graded_input_links_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_graded_input_links_v_version_kinds" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__graded_input_links_v_version_kinds",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_graded_input_links_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_name" varchar,
  	"version_publisher" varchar,
  	"version_url" varchar,
  	"version_description" varchar,
  	"version_batches_from" numeric,
  	"version_batches_until" numeric,
  	"version_cefr_min" "enum__graded_input_links_v_version_cefr_min",
  	"version_cefr_max" "enum__graded_input_links_v_version_cefr_max",
  	"version_level_by" "enum__graded_input_links_v_version_level_by",
  	"version_transcript" "enum__graded_input_links_v_version_transcript",
  	"version_free" boolean DEFAULT true,
  	"version_account" "enum__graded_input_links_v_version_account",
  	"version_maintained" "enum__graded_input_links_v_version_maintained",
  	"version_license_note" varchar,
  	"version_terms_url" varchar,
  	"version_checked_date" timestamp(3) with time zone,
  	"version_order" numeric,
  	"version_lifecycle_status" "enum__graded_input_links_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__graded_input_links_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "reading_pool_id" integer;
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "graded_input_links_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "reading_pool_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "graded_input_links_id" integer;
  ALTER TABLE "_reading_pool_v" ADD CONSTRAINT "_reading_pool_v_parent_id_reading_pool_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."reading_pool"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "graded_input_links_kinds" ADD CONSTRAINT "graded_input_links_kinds_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."graded_input_links"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_graded_input_links_v_version_kinds" ADD CONSTRAINT "_graded_input_links_v_version_kinds_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_graded_input_links_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_graded_input_links_v" ADD CONSTRAINT "_graded_input_links_v_parent_id_graded_input_links_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."graded_input_links"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "reading_pool_batch_idx" ON "reading_pool" USING btree ("batch");
  CREATE INDEX "reading_pool_lifecycle_status_idx" ON "reading_pool" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "reading_pool_import_key_idx" ON "reading_pool" USING btree ("import_key");
  CREATE INDEX "reading_pool_edited_idx" ON "reading_pool" USING btree ("edited");
  CREATE INDEX "reading_pool_open_import_conflict_idx" ON "reading_pool" USING btree ("open_import_conflict");
  CREATE INDEX "reading_pool_updated_at_idx" ON "reading_pool" USING btree ("updated_at");
  CREATE INDEX "reading_pool_created_at_idx" ON "reading_pool" USING btree ("created_at");
  CREATE INDEX "reading_pool__status_idx" ON "reading_pool" USING btree ("_status");
  CREATE INDEX "batch_order_idx" ON "reading_pool" USING btree ("batch","order");
  CREATE INDEX "_reading_pool_v_parent_idx" ON "_reading_pool_v" USING btree ("parent_id");
  CREATE INDEX "_reading_pool_v_version_version_batch_idx" ON "_reading_pool_v" USING btree ("version_batch");
  CREATE INDEX "_reading_pool_v_version_version_lifecycle_status_idx" ON "_reading_pool_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_reading_pool_v_version_version_import_key_idx" ON "_reading_pool_v" USING btree ("version_import_key");
  CREATE INDEX "_reading_pool_v_version_version_edited_idx" ON "_reading_pool_v" USING btree ("version_edited");
  CREATE INDEX "_reading_pool_v_version_version_open_import_conflict_idx" ON "_reading_pool_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_reading_pool_v_version_version_updated_at_idx" ON "_reading_pool_v" USING btree ("version_updated_at");
  CREATE INDEX "_reading_pool_v_version_version_created_at_idx" ON "_reading_pool_v" USING btree ("version_created_at");
  CREATE INDEX "_reading_pool_v_version_version__status_idx" ON "_reading_pool_v" USING btree ("version__status");
  CREATE INDEX "_reading_pool_v_created_at_idx" ON "_reading_pool_v" USING btree ("created_at");
  CREATE INDEX "_reading_pool_v_updated_at_idx" ON "_reading_pool_v" USING btree ("updated_at");
  CREATE INDEX "_reading_pool_v_latest_idx" ON "_reading_pool_v" USING btree ("latest");
  CREATE INDEX "version_batch_version_order_idx" ON "_reading_pool_v" USING btree ("version_batch","version_order");
  CREATE INDEX "graded_input_links_kinds_order_idx" ON "graded_input_links_kinds" USING btree ("order");
  CREATE INDEX "graded_input_links_kinds_parent_idx" ON "graded_input_links_kinds" USING btree ("parent_id");
  CREATE INDEX "graded_input_links_batches_batches_from_idx" ON "graded_input_links" USING btree ("batches_from");
  CREATE INDEX "graded_input_links_order_idx" ON "graded_input_links" USING btree ("order");
  CREATE INDEX "graded_input_links_lifecycle_status_idx" ON "graded_input_links" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "graded_input_links_import_key_idx" ON "graded_input_links" USING btree ("import_key");
  CREATE INDEX "graded_input_links_edited_idx" ON "graded_input_links" USING btree ("edited");
  CREATE INDEX "graded_input_links_open_import_conflict_idx" ON "graded_input_links" USING btree ("open_import_conflict");
  CREATE INDEX "graded_input_links_updated_at_idx" ON "graded_input_links" USING btree ("updated_at");
  CREATE INDEX "graded_input_links_created_at_idx" ON "graded_input_links" USING btree ("created_at");
  CREATE INDEX "graded_input_links__status_idx" ON "graded_input_links" USING btree ("_status");
  CREATE INDEX "_graded_input_links_v_version_kinds_order_idx" ON "_graded_input_links_v_version_kinds" USING btree ("order");
  CREATE INDEX "_graded_input_links_v_version_kinds_parent_idx" ON "_graded_input_links_v_version_kinds" USING btree ("parent_id");
  CREATE INDEX "_graded_input_links_v_parent_idx" ON "_graded_input_links_v" USING btree ("parent_id");
  CREATE INDEX "_graded_input_links_v_version_batches_version_batches_fr_idx" ON "_graded_input_links_v" USING btree ("version_batches_from");
  CREATE INDEX "_graded_input_links_v_version_version_order_idx" ON "_graded_input_links_v" USING btree ("version_order");
  CREATE INDEX "_graded_input_links_v_version_version_lifecycle_status_idx" ON "_graded_input_links_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_graded_input_links_v_version_version_import_key_idx" ON "_graded_input_links_v" USING btree ("version_import_key");
  CREATE INDEX "_graded_input_links_v_version_version_edited_idx" ON "_graded_input_links_v" USING btree ("version_edited");
  CREATE INDEX "_graded_input_links_v_version_version_open_import_confli_idx" ON "_graded_input_links_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_graded_input_links_v_version_version_updated_at_idx" ON "_graded_input_links_v" USING btree ("version_updated_at");
  CREATE INDEX "_graded_input_links_v_version_version_created_at_idx" ON "_graded_input_links_v" USING btree ("version_created_at");
  CREATE INDEX "_graded_input_links_v_version_version__status_idx" ON "_graded_input_links_v" USING btree ("version__status");
  CREATE INDEX "_graded_input_links_v_created_at_idx" ON "_graded_input_links_v" USING btree ("created_at");
  CREATE INDEX "_graded_input_links_v_updated_at_idx" ON "_graded_input_links_v" USING btree ("updated_at");
  CREATE INDEX "_graded_input_links_v_latest_idx" ON "_graded_input_links_v" USING btree ("latest");
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_reading_pool_fk" FOREIGN KEY ("reading_pool_id") REFERENCES "public"."reading_pool"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_graded_input_links_fk" FOREIGN KEY ("graded_input_links_id") REFERENCES "public"."graded_input_links"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_reading_pool_fk" FOREIGN KEY ("reading_pool_id") REFERENCES "public"."reading_pool"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_graded_input_links_fk" FOREIGN KEY ("graded_input_links_id") REFERENCES "public"."graded_input_links"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "import_conflicts_rels_reading_pool_id_idx" ON "import_conflicts_rels" USING btree ("reading_pool_id");
  CREATE INDEX "import_conflicts_rels_graded_input_links_id_idx" ON "import_conflicts_rels" USING btree ("graded_input_links_id");
  CREATE INDEX "payload_locked_documents_rels_reading_pool_id_idx" ON "payload_locked_documents_rels" USING btree ("reading_pool_id");
  CREATE INDEX "payload_locked_documents_rels_graded_input_links_id_idx" ON "payload_locked_documents_rels" USING btree ("graded_input_links_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Rolling back removes the reading pool and the graded-input links with
  // their content, so their import history goes too: the count rows and
  // conflicts of the two collections (a conflict's rels go with it), and
  // admin locks on their documents. The collection enums cannot be narrowed
  // while rows still name them. The foreign keys to the two tables are
  // dropped before the tables (Payload generated them after the
  // `DROP TABLE ... CASCADE`, which had already removed them).
  await db.execute(sql`
   DELETE FROM "import_runs_counts" WHERE "collection" IN ('reading-pool', 'graded-input-links');
  DELETE FROM "import_conflicts" WHERE "collection" IN ('reading-pool', 'graded-input-links');
  DELETE FROM "payload_locked_documents_rels" WHERE "reading_pool_id" IS NOT NULL OR "graded_input_links_id" IS NOT NULL;
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT "import_conflicts_rels_reading_pool_fk";
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT "import_conflicts_rels_graded_input_links_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_reading_pool_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_graded_input_links_fk";
  ALTER TABLE "reading_pool" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_reading_pool_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "graded_input_links_kinds" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "graded_input_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_graded_input_links_v_version_kinds" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_graded_input_links_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "reading_pool" CASCADE;
  DROP TABLE "_reading_pool_v" CASCADE;
  DROP TABLE "graded_input_links_kinds" CASCADE;
  DROP TABLE "graded_input_links" CASCADE;
  DROP TABLE "_graded_input_links_v_version_kinds" CASCADE;
  DROP TABLE "_graded_input_links_v" CASCADE;
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_counts_collection";
  CREATE TYPE "public"."enum_import_runs_counts_collection" AS ENUM('gender-rules', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'examples', 'cefr-milestones');
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_counts_collection" USING "collection"::"public"."enum_import_runs_counts_collection";
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('gender-rules', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'examples');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "import_conflicts_rels_reading_pool_id_idx";
  DROP INDEX "import_conflicts_rels_graded_input_links_id_idx";
  DROP INDEX "payload_locked_documents_rels_reading_pool_id_idx";
  DROP INDEX "payload_locked_documents_rels_graded_input_links_id_idx";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "reading_pool_id";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "graded_input_links_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "reading_pool_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "graded_input_links_id";
  DROP TYPE "public"."enum_reading_pool_kind";
  DROP TYPE "public"."enum_reading_pool_lifecycle_status";
  DROP TYPE "public"."enum_reading_pool_status";
  DROP TYPE "public"."enum__reading_pool_v_version_kind";
  DROP TYPE "public"."enum__reading_pool_v_version_lifecycle_status";
  DROP TYPE "public"."enum__reading_pool_v_version_status";
  DROP TYPE "public"."enum_graded_input_links_kinds";
  DROP TYPE "public"."enum_graded_input_links_cefr_min";
  DROP TYPE "public"."enum_graded_input_links_cefr_max";
  DROP TYPE "public"."enum_graded_input_links_level_by";
  DROP TYPE "public"."enum_graded_input_links_transcript";
  DROP TYPE "public"."enum_graded_input_links_account";
  DROP TYPE "public"."enum_graded_input_links_maintained";
  DROP TYPE "public"."enum_graded_input_links_lifecycle_status";
  DROP TYPE "public"."enum_graded_input_links_status";
  DROP TYPE "public"."enum__graded_input_links_v_version_kinds";
  DROP TYPE "public"."enum__graded_input_links_v_version_cefr_min";
  DROP TYPE "public"."enum__graded_input_links_v_version_cefr_max";
  DROP TYPE "public"."enum__graded_input_links_v_version_level_by";
  DROP TYPE "public"."enum__graded_input_links_v_version_transcript";
  DROP TYPE "public"."enum__graded_input_links_v_version_account";
  DROP TYPE "public"."enum__graded_input_links_v_version_maintained";
  DROP TYPE "public"."enum__graded_input_links_v_version_lifecycle_status";
  DROP TYPE "public"."enum__graded_input_links_v_version_status";`)
}
