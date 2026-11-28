import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

import { moveEmbeddedWordExamples } from '../src/lib/payload/migrations/move-word-examples'

export async function up({ db, payload }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_examples_kind" AS ENUM('learner-sentence', 'dictionary-example', 'film-tv-line', 'news-sentence');
  CREATE TYPE "public"."enum_examples_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_examples_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__examples_v_version_kind" AS ENUM('learner-sentence', 'dictionary-example', 'film-tv-line', 'news-sentence');
  CREATE TYPE "public"."enum__examples_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__examples_v_version_status" AS ENUM('draft', 'published');
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'examples' BEFORE 'cefr-milestones';
  ALTER TYPE "public"."enum_import_runs_conflicts_collection" ADD VALUE 'examples';
  ALTER TYPE "public"."enum_import_runs_archived_collection" ADD VALUE 'examples';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'examples';
  CREATE TABLE "examples" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"german_sentence" varchar,
  	"english_translation" varchar,
  	"word_id" integer,
  	"meaning_id" varchar,
  	"kind" "enum_examples_kind",
  	"order" numeric,
  	"recording_url" varchar,
  	"has_recording" boolean DEFAULT false,
  	"news_article_url" varchar,
  	"news_date" timestamp(3) with time zone,
  	"lifecycle_status" "enum_examples_lifecycle_status" DEFAULT 'active',
  	"scores_other_words_max_batch" numeric,
  	"scores_unknown_words" numeric,
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_examples_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_examples_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_german_sentence" varchar,
  	"version_english_translation" varchar,
  	"version_word_id" integer,
  	"version_meaning_id" varchar,
  	"version_kind" "enum__examples_v_version_kind",
  	"version_order" numeric,
  	"version_recording_url" varchar,
  	"version_has_recording" boolean DEFAULT false,
  	"version_news_article_url" varchar,
  	"version_news_date" timestamp(3) with time zone,
  	"version_lifecycle_status" "enum__examples_v_version_lifecycle_status" DEFAULT 'active',
  	"version_scores_other_words_max_batch" numeric,
  	"version_scores_unknown_words" numeric,
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__examples_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  ALTER TABLE "import_runs_rels" ADD COLUMN "examples_id" integer;
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "examples_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "examples_id" integer;
  ALTER TABLE "examples" ADD CONSTRAINT "examples_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_examples_v" ADD CONSTRAINT "_examples_v_parent_id_examples_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."examples"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_examples_v" ADD CONSTRAINT "_examples_v_version_word_id_words_id_fk" FOREIGN KEY ("version_word_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "examples_word_idx" ON "examples" USING btree ("word_id");
  CREATE INDEX "examples_meaning_id_idx" ON "examples" USING btree ("meaning_id");
  CREATE INDEX "examples_kind_idx" ON "examples" USING btree ("kind");
  CREATE INDEX "examples_order_idx" ON "examples" USING btree ("order");
  CREATE INDEX "examples_has_recording_idx" ON "examples" USING btree ("has_recording");
  CREATE INDEX "examples_lifecycle_status_idx" ON "examples" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "examples_import_key_idx" ON "examples" USING btree ("import_key");
  CREATE INDEX "examples_edited_idx" ON "examples" USING btree ("edited");
  CREATE INDEX "examples_open_import_conflict_idx" ON "examples" USING btree ("open_import_conflict");
  CREATE INDEX "examples_updated_at_idx" ON "examples" USING btree ("updated_at");
  CREATE INDEX "examples_created_at_idx" ON "examples" USING btree ("created_at");
  CREATE INDEX "examples__status_idx" ON "examples" USING btree ("_status");
  CREATE INDEX "_examples_v_parent_idx" ON "_examples_v" USING btree ("parent_id");
  CREATE INDEX "_examples_v_version_version_word_idx" ON "_examples_v" USING btree ("version_word_id");
  CREATE INDEX "_examples_v_version_version_meaning_id_idx" ON "_examples_v" USING btree ("version_meaning_id");
  CREATE INDEX "_examples_v_version_version_kind_idx" ON "_examples_v" USING btree ("version_kind");
  CREATE INDEX "_examples_v_version_version_order_idx" ON "_examples_v" USING btree ("version_order");
  CREATE INDEX "_examples_v_version_version_has_recording_idx" ON "_examples_v" USING btree ("version_has_recording");
  CREATE INDEX "_examples_v_version_version_lifecycle_status_idx" ON "_examples_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_examples_v_version_version_import_key_idx" ON "_examples_v" USING btree ("version_import_key");
  CREATE INDEX "_examples_v_version_version_edited_idx" ON "_examples_v" USING btree ("version_edited");
  CREATE INDEX "_examples_v_version_version_open_import_conflict_idx" ON "_examples_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_examples_v_version_version_updated_at_idx" ON "_examples_v" USING btree ("version_updated_at");
  CREATE INDEX "_examples_v_version_version_created_at_idx" ON "_examples_v" USING btree ("version_created_at");
  CREATE INDEX "_examples_v_version_version__status_idx" ON "_examples_v" USING btree ("version__status");
  CREATE INDEX "_examples_v_created_at_idx" ON "_examples_v" USING btree ("created_at");
  CREATE INDEX "_examples_v_updated_at_idx" ON "_examples_v" USING btree ("updated_at");
  CREATE INDEX "_examples_v_latest_idx" ON "_examples_v" USING btree ("latest");
  ALTER TABLE "import_runs_rels" ADD CONSTRAINT "import_runs_rels_examples_fk" FOREIGN KEY ("examples_id") REFERENCES "public"."examples"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_examples_fk" FOREIGN KEY ("examples_id") REFERENCES "public"."examples"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_examples_fk" FOREIGN KEY ("examples_id") REFERENCES "public"."examples"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "import_runs_rels_examples_id_idx" ON "import_runs_rels" USING btree ("examples_id");
  CREATE INDEX "import_conflicts_rels_examples_id_idx" ON "import_conflicts_rels" USING btree ("examples_id");
  CREATE INDEX "payload_locked_documents_rels_examples_id_idx" ON "payload_locked_documents_rels" USING btree ("examples_id");`)

  // The words' embedded examples become examples before the embedded field goes.
  await moveEmbeddedWordExamples({ db, payload })

  await db.execute(sql`
  ALTER TABLE "words_examples" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_words_v_version_examples" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "words_examples" CASCADE;
  DROP TABLE "_words_v_version_examples" CASCADE;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "words_examples" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"german_sentence" varchar,
  	"english_explanation" varchar,
  	"bangla_explanation" varchar
  );
  
  CREATE TABLE "_words_v_version_examples" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"german_sentence" varchar,
  	"english_explanation" varchar,
  	"bangla_explanation" varchar,
  	"_uuid" varchar
  );
  
  -- Examples written in Vashabid (no import key) go back onto their words as embedded examples.
  INSERT INTO "words_examples" ("_order", "_parent_id", "id", "german_sentence", "english_explanation")
  SELECT
    row_number() OVER (PARTITION BY "word_id" ORDER BY "order", "id"), "word_id",
    substr(md5(random()::text || "id"::text), 1, 24), "german_sentence", "english_translation"
  FROM "examples"
  WHERE "import_key" IS NULL AND "word_id" IS NOT NULL;

  ALTER TABLE "import_runs_rels" DROP CONSTRAINT "import_runs_rels_examples_fk";
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT "import_conflicts_rels_examples_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_examples_fk";
  ALTER TABLE "examples" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_examples_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "examples" CASCADE;
  DROP TABLE "_examples_v" CASCADE;
  -- Rows of import runs and conflicts that name examples go before the enums shrink.
  DELETE FROM "import_runs_counts" WHERE "collection"::text = 'examples';
  DELETE FROM "import_runs_conflicts" WHERE "collection"::text = 'examples';
  DELETE FROM "import_runs_archived" WHERE "collection"::text = 'examples';
  DELETE FROM "import_conflicts" WHERE "collection"::text = 'examples';
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_counts_collection";
  CREATE TYPE "public"."enum_import_runs_counts_collection" AS ENUM('gender-rules', 'words', 'batches', 'grammar-topics', 'cefr-milestones');
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_counts_collection" USING "collection"::"public"."enum_import_runs_counts_collection";
  ALTER TABLE "import_runs_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_conflicts_collection";
  CREATE TYPE "public"."enum_import_runs_conflicts_collection" AS ENUM('gender-rules', 'words', 'batches', 'grammar-topics');
  ALTER TABLE "import_runs_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_conflicts_collection" USING "collection"::"public"."enum_import_runs_conflicts_collection";
  ALTER TABLE "import_runs_archived" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_archived_collection";
  CREATE TYPE "public"."enum_import_runs_archived_collection" AS ENUM('gender-rules', 'words', 'batches', 'grammar-topics');
  ALTER TABLE "import_runs_archived" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_archived_collection" USING "collection"::"public"."enum_import_runs_archived_collection";
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('gender-rules', 'words', 'batches', 'grammar-topics');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "import_runs_rels_examples_id_idx";
  DROP INDEX "import_conflicts_rels_examples_id_idx";
  DROP INDEX "payload_locked_documents_rels_examples_id_idx";
  ALTER TABLE "words_examples" ADD CONSTRAINT "words_examples_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_examples" ADD CONSTRAINT "_words_v_version_examples_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "words_examples_order_idx" ON "words_examples" USING btree ("_order");
  CREATE INDEX "words_examples_parent_id_idx" ON "words_examples" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_examples_order_idx" ON "_words_v_version_examples" USING btree ("_order");
  CREATE INDEX "_words_v_version_examples_parent_id_idx" ON "_words_v_version_examples" USING btree ("_parent_id");
  ALTER TABLE "import_runs_rels" DROP COLUMN "examples_id";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "examples_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "examples_id";
  DROP TYPE "public"."enum_examples_kind";
  DROP TYPE "public"."enum_examples_lifecycle_status";
  DROP TYPE "public"."enum_examples_status";
  DROP TYPE "public"."enum__examples_v_version_kind";
  DROP TYPE "public"."enum__examples_v_version_lifecycle_status";
  DROP TYPE "public"."enum__examples_v_version_status";`)
}
