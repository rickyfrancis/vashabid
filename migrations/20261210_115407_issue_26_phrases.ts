import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_phrases_types" AS ENUM('expression', 'fixed-phrase', 'idiom', 'proverb', 'greeting', 'saying', 'phrase');
  CREATE TYPE "public"."enum_phrases_usage_labels" AS ENUM('vulgar', 'offensive', 'derogatory', 'impolite', 'slang', 'colloquial', 'euphemistic', 'humorous', 'formal', 'literary', 'outdated', 'archaic', 'historical', 'rare', 'figurative', 'austrian', 'swiss', 'regional', 'regional-gdr');
  CREATE TYPE "public"."enum_phrases_type" AS ENUM('expression', 'fixed-phrase', 'idiom', 'proverb', 'greeting', 'saying', 'phrase');
  CREATE TYPE "public"."enum_phrases_example_kind" AS ENUM('learner-sentence', 'dictionary-example', 'film-tv-line', 'news-sentence');
  CREATE TYPE "public"."enum_phrases_measures_match" AS ENUM('sequence', 'tight', 'window');
  CREATE TYPE "public"."enum_phrases_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_phrases_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__phrases_v_version_types" AS ENUM('expression', 'fixed-phrase', 'idiom', 'proverb', 'greeting', 'saying', 'phrase');
  CREATE TYPE "public"."enum__phrases_v_version_usage_labels" AS ENUM('vulgar', 'offensive', 'derogatory', 'impolite', 'slang', 'colloquial', 'euphemistic', 'humorous', 'formal', 'literary', 'outdated', 'archaic', 'historical', 'rare', 'figurative', 'austrian', 'swiss', 'regional', 'regional-gdr');
  CREATE TYPE "public"."enum__phrases_v_version_type" AS ENUM('expression', 'fixed-phrase', 'idiom', 'proverb', 'greeting', 'saying', 'phrase');
  CREATE TYPE "public"."enum__phrases_v_version_example_kind" AS ENUM('learner-sentence', 'dictionary-example', 'film-tv-line', 'news-sentence');
  CREATE TYPE "public"."enum__phrases_v_version_measures_match" AS ENUM('sequence', 'tight', 'window');
  CREATE TYPE "public"."enum__phrases_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__phrases_v_version_status" AS ENUM('draft', 'published');
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'phrases' BEFORE 'cefr-milestones';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'phrases';
  CREATE TABLE "phrases_variants" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"variant" varchar
  );
  
  CREATE TABLE "phrases_types" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_phrases_types",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "phrases_usage_labels" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_phrases_usage_labels",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "phrases_english_terms" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"term" varchar
  );
  
  CREATE TABLE "phrases_words" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"word_id" integer,
  	"headword" boolean DEFAULT false
  );
  
  CREATE TABLE "phrases" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"phrase" varchar,
  	"generate_slug" boolean DEFAULT true,
  	"slug" varchar,
  	"type" "enum_phrases_type",
  	"german_note" varchar,
  	"example_german_sentence" varchar,
  	"example_english_translation" varchar,
  	"example_kind" "enum_phrases_example_kind",
  	"example_source_id" numeric,
  	"measures_sort" numeric,
  	"measures_tatoeba_count" numeric,
  	"measures_leipzig_frequency" numeric,
  	"measures_leipzig_unit" varchar,
  	"measures_match" "enum_phrases_measures_match",
  	"lifecycle_status" "enum_phrases_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_phrases_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_phrases_v_version_variants" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"variant" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_phrases_v_version_types" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__phrases_v_version_types",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_phrases_v_version_usage_labels" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__phrases_v_version_usage_labels",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_phrases_v_version_english_terms" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"term" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_phrases_v_version_words" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"word_id" integer,
  	"headword" boolean DEFAULT false,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_phrases_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_phrase" varchar,
  	"version_generate_slug" boolean DEFAULT true,
  	"version_slug" varchar,
  	"version_type" "enum__phrases_v_version_type",
  	"version_german_note" varchar,
  	"version_example_german_sentence" varchar,
  	"version_example_english_translation" varchar,
  	"version_example_kind" "enum__phrases_v_version_example_kind",
  	"version_example_source_id" numeric,
  	"version_measures_sort" numeric,
  	"version_measures_tatoeba_count" numeric,
  	"version_measures_leipzig_frequency" numeric,
  	"version_measures_leipzig_unit" varchar,
  	"version_measures_match" "enum__phrases_v_version_measures_match",
  	"version_lifecycle_status" "enum__phrases_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__phrases_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  ALTER TABLE "words" ADD COLUMN "main_phrase_phrase" varchar;
  ALTER TABLE "words" ADD COLUMN "main_phrase_english" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_main_phrase_phrase" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_main_phrase_english" varchar;
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "phrases_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "phrases_id" integer;
  ALTER TABLE "phrases_variants" ADD CONSTRAINT "phrases_variants_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."phrases"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "phrases_types" ADD CONSTRAINT "phrases_types_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."phrases"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "phrases_usage_labels" ADD CONSTRAINT "phrases_usage_labels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."phrases"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "phrases_english_terms" ADD CONSTRAINT "phrases_english_terms_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."phrases"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "phrases_words" ADD CONSTRAINT "phrases_words_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "phrases_words" ADD CONSTRAINT "phrases_words_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."phrases"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_phrases_v_version_variants" ADD CONSTRAINT "_phrases_v_version_variants_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_phrases_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_phrases_v_version_types" ADD CONSTRAINT "_phrases_v_version_types_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_phrases_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_phrases_v_version_usage_labels" ADD CONSTRAINT "_phrases_v_version_usage_labels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_phrases_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_phrases_v_version_english_terms" ADD CONSTRAINT "_phrases_v_version_english_terms_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_phrases_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_phrases_v_version_words" ADD CONSTRAINT "_phrases_v_version_words_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_phrases_v_version_words" ADD CONSTRAINT "_phrases_v_version_words_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_phrases_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_phrases_v" ADD CONSTRAINT "_phrases_v_parent_id_phrases_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."phrases"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "phrases_variants_order_idx" ON "phrases_variants" USING btree ("_order");
  CREATE INDEX "phrases_variants_parent_id_idx" ON "phrases_variants" USING btree ("_parent_id");
  CREATE INDEX "phrases_types_order_idx" ON "phrases_types" USING btree ("order");
  CREATE INDEX "phrases_types_parent_idx" ON "phrases_types" USING btree ("parent_id");
  CREATE INDEX "phrases_usage_labels_order_idx" ON "phrases_usage_labels" USING btree ("order");
  CREATE INDEX "phrases_usage_labels_parent_idx" ON "phrases_usage_labels" USING btree ("parent_id");
  CREATE INDEX "phrases_english_terms_order_idx" ON "phrases_english_terms" USING btree ("_order");
  CREATE INDEX "phrases_english_terms_parent_id_idx" ON "phrases_english_terms" USING btree ("_parent_id");
  CREATE INDEX "phrases_words_order_idx" ON "phrases_words" USING btree ("_order");
  CREATE INDEX "phrases_words_parent_id_idx" ON "phrases_words" USING btree ("_parent_id");
  CREATE INDEX "phrases_words_word_idx" ON "phrases_words" USING btree ("word_id");
  CREATE INDEX "phrases_phrase_idx" ON "phrases" USING btree ("phrase");
  CREATE UNIQUE INDEX "phrases_slug_idx" ON "phrases" USING btree ("slug");
  CREATE INDEX "phrases_type_idx" ON "phrases" USING btree ("type");
  CREATE INDEX "phrases_measures_measures_sort_idx" ON "phrases" USING btree ("measures_sort");
  CREATE INDEX "phrases_lifecycle_status_idx" ON "phrases" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "phrases_import_key_idx" ON "phrases" USING btree ("import_key");
  CREATE INDEX "phrases_edited_idx" ON "phrases" USING btree ("edited");
  CREATE INDEX "phrases_open_import_conflict_idx" ON "phrases" USING btree ("open_import_conflict");
  CREATE INDEX "phrases_updated_at_idx" ON "phrases" USING btree ("updated_at");
  CREATE INDEX "phrases_created_at_idx" ON "phrases" USING btree ("created_at");
  CREATE INDEX "phrases__status_idx" ON "phrases" USING btree ("_status");
  CREATE INDEX "_phrases_v_version_variants_order_idx" ON "_phrases_v_version_variants" USING btree ("_order");
  CREATE INDEX "_phrases_v_version_variants_parent_id_idx" ON "_phrases_v_version_variants" USING btree ("_parent_id");
  CREATE INDEX "_phrases_v_version_types_order_idx" ON "_phrases_v_version_types" USING btree ("order");
  CREATE INDEX "_phrases_v_version_types_parent_idx" ON "_phrases_v_version_types" USING btree ("parent_id");
  CREATE INDEX "_phrases_v_version_usage_labels_order_idx" ON "_phrases_v_version_usage_labels" USING btree ("order");
  CREATE INDEX "_phrases_v_version_usage_labels_parent_idx" ON "_phrases_v_version_usage_labels" USING btree ("parent_id");
  CREATE INDEX "_phrases_v_version_english_terms_order_idx" ON "_phrases_v_version_english_terms" USING btree ("_order");
  CREATE INDEX "_phrases_v_version_english_terms_parent_id_idx" ON "_phrases_v_version_english_terms" USING btree ("_parent_id");
  CREATE INDEX "_phrases_v_version_words_order_idx" ON "_phrases_v_version_words" USING btree ("_order");
  CREATE INDEX "_phrases_v_version_words_parent_id_idx" ON "_phrases_v_version_words" USING btree ("_parent_id");
  CREATE INDEX "_phrases_v_version_words_word_idx" ON "_phrases_v_version_words" USING btree ("word_id");
  CREATE INDEX "_phrases_v_parent_idx" ON "_phrases_v" USING btree ("parent_id");
  CREATE INDEX "_phrases_v_version_version_phrase_idx" ON "_phrases_v" USING btree ("version_phrase");
  CREATE INDEX "_phrases_v_version_version_slug_idx" ON "_phrases_v" USING btree ("version_slug");
  CREATE INDEX "_phrases_v_version_version_type_idx" ON "_phrases_v" USING btree ("version_type");
  CREATE INDEX "_phrases_v_version_measures_version_measures_sort_idx" ON "_phrases_v" USING btree ("version_measures_sort");
  CREATE INDEX "_phrases_v_version_version_lifecycle_status_idx" ON "_phrases_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_phrases_v_version_version_import_key_idx" ON "_phrases_v" USING btree ("version_import_key");
  CREATE INDEX "_phrases_v_version_version_edited_idx" ON "_phrases_v" USING btree ("version_edited");
  CREATE INDEX "_phrases_v_version_version_open_import_conflict_idx" ON "_phrases_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_phrases_v_version_version_updated_at_idx" ON "_phrases_v" USING btree ("version_updated_at");
  CREATE INDEX "_phrases_v_version_version_created_at_idx" ON "_phrases_v" USING btree ("version_created_at");
  CREATE INDEX "_phrases_v_version_version__status_idx" ON "_phrases_v" USING btree ("version__status");
  CREATE INDEX "_phrases_v_created_at_idx" ON "_phrases_v" USING btree ("created_at");
  CREATE INDEX "_phrases_v_updated_at_idx" ON "_phrases_v" USING btree ("updated_at");
  CREATE INDEX "_phrases_v_latest_idx" ON "_phrases_v" USING btree ("latest");
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_phrases_fk" FOREIGN KEY ("phrases_id") REFERENCES "public"."phrases"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_phrases_fk" FOREIGN KEY ("phrases_id") REFERENCES "public"."phrases"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "import_conflicts_rels_phrases_id_idx" ON "import_conflicts_rels" USING btree ("phrases_id");
  CREATE INDEX "payload_locked_documents_rels_phrases_id_idx" ON "payload_locked_documents_rels" USING btree ("phrases_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // The import's history and admin locks name phrases: cleared first, so the
  // collection enums can narrow while no row still names them. The foreign
  // keys to phrases are dropped before the tables (Payload generated them
  // after the `DROP TABLE ... CASCADE`, which had already removed them).
  await db.execute(sql`
   DELETE FROM "import_runs_counts" WHERE "collection" = 'phrases';
  DELETE FROM "import_conflicts" WHERE "collection" = 'phrases';
  DELETE FROM "payload_locked_documents_rels" WHERE "phrases_id" IS NOT NULL;
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT "import_conflicts_rels_phrases_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_phrases_fk";
   ALTER TABLE "phrases_variants" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "phrases_types" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "phrases_usage_labels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "phrases_english_terms" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "phrases_words" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "phrases" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_phrases_v_version_variants" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_phrases_v_version_types" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_phrases_v_version_usage_labels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_phrases_v_version_english_terms" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_phrases_v_version_words" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_phrases_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "phrases_variants" CASCADE;
  DROP TABLE "phrases_types" CASCADE;
  DROP TABLE "phrases_usage_labels" CASCADE;
  DROP TABLE "phrases_english_terms" CASCADE;
  DROP TABLE "phrases_words" CASCADE;
  DROP TABLE "phrases" CASCADE;
  DROP TABLE "_phrases_v_version_variants" CASCADE;
  DROP TABLE "_phrases_v_version_types" CASCADE;
  DROP TABLE "_phrases_v_version_usage_labels" CASCADE;
  DROP TABLE "_phrases_v_version_english_terms" CASCADE;
  DROP TABLE "_phrases_v_version_words" CASCADE;
  DROP TABLE "_phrases_v" CASCADE;
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_counts_collection";
  CREATE TYPE "public"."enum_import_runs_counts_collection" AS ENUM('gender-rules', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'examples', 'reading-pool', 'graded-input-links', 'cefr-milestones');
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_counts_collection" USING "collection"::"public"."enum_import_runs_counts_collection";
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('gender-rules', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'examples', 'reading-pool', 'graded-input-links');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "import_conflicts_rels_phrases_id_idx";
  DROP INDEX "payload_locked_documents_rels_phrases_id_idx";
  ALTER TABLE "words" DROP COLUMN "main_phrase_phrase";
  ALTER TABLE "words" DROP COLUMN "main_phrase_english";
  ALTER TABLE "_words_v" DROP COLUMN "version_main_phrase_phrase";
  ALTER TABLE "_words_v" DROP COLUMN "version_main_phrase_english";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "phrases_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "phrases_id";
  DROP TYPE "public"."enum_phrases_types";
  DROP TYPE "public"."enum_phrases_usage_labels";
  DROP TYPE "public"."enum_phrases_type";
  DROP TYPE "public"."enum_phrases_example_kind";
  DROP TYPE "public"."enum_phrases_measures_match";
  DROP TYPE "public"."enum_phrases_lifecycle_status";
  DROP TYPE "public"."enum_phrases_status";
  DROP TYPE "public"."enum__phrases_v_version_types";
  DROP TYPE "public"."enum__phrases_v_version_usage_labels";
  DROP TYPE "public"."enum__phrases_v_version_type";
  DROP TYPE "public"."enum__phrases_v_version_example_kind";
  DROP TYPE "public"."enum__phrases_v_version_measures_match";
  DROP TYPE "public"."enum__phrases_v_version_lifecycle_status";
  DROP TYPE "public"."enum__phrases_v_version_status";`)
}
