import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_topic_tags_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__topic_tags_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_words_fixed_prepositions_grammatical_case" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum_words_fixed_prepositions_confidence" AS ENUM('dictionary', 'object', 'co-occurrence');
  CREATE TYPE "public"."enum_words_fixed_prepositions_example_kind" AS ENUM('learner-sentence', 'dictionary-example', 'film-tv-line', 'news-sentence');
  CREATE TYPE "public"."enum_words_collocations_partner_word_type" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'interjection', 'pronoun', 'numeral', 'article-determiner', 'preposition-contraction', 'particle');
  CREATE TYPE "public"."enum_words_collocations_pattern" AS ENUM('verb-object', 'adjective-noun', 'verb-prep-noun', 'verb-preposition', 'verb-adverb', 'noun-preposition', 'adjective-preposition');
  CREATE TYPE "public"."enum_words_collocations_grammatical_case" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum_words_collocations_example_kind" AS ENUM('learner-sentence', 'dictionary-example', 'film-tv-line', 'news-sentence');
  CREATE TYPE "public"."enum_words_collocations_fixed" AS ENUM('verb-prepositions', 'fixed-prepositions');
  CREATE TYPE "public"."enum_words_collocations_fixed_case" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum_words_word_family_word_type" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'interjection', 'pronoun', 'numeral', 'article-determiner', 'preposition-contraction', 'particle');
  CREATE TYPE "public"."enum_words_word_family_relation" AS ENUM('base', 'base-of-base', 'derived', 'derived-of-derived', 'sibling', 'related');
  CREATE TYPE "public"."enum_words_compounds_word_type" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'interjection', 'pronoun', 'numeral', 'article-determiner', 'preposition-contraction', 'particle');
  CREATE TYPE "public"."enum_words_compounds_position" AS ENUM('first', 'middle', 'last');
  CREATE TYPE "public"."enum_words_word_parts_word_type" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'interjection', 'pronoun', 'numeral', 'article-determiner', 'preposition-contraction', 'particle');
  CREATE TYPE "public"."enum_words_word_parts_kind" AS ENUM('compound', 'derivation', 'conversion');
  CREATE TYPE "public"."enum_words_word_parts_role" AS ENUM('part', 'prefix', 'suffix', 'linking');
  CREATE TYPE "public"."enum__words_v_version_fixed_prepositions_grammatical_case" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum__words_v_version_fixed_prepositions_confidence" AS ENUM('dictionary', 'object', 'co-occurrence');
  CREATE TYPE "public"."enum__words_v_version_fixed_prepositions_example_kind" AS ENUM('learner-sentence', 'dictionary-example', 'film-tv-line', 'news-sentence');
  CREATE TYPE "public"."enum__words_v_version_collocations_partner_word_type" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'interjection', 'pronoun', 'numeral', 'article-determiner', 'preposition-contraction', 'particle');
  CREATE TYPE "public"."enum__words_v_version_collocations_pattern" AS ENUM('verb-object', 'adjective-noun', 'verb-prep-noun', 'verb-preposition', 'verb-adverb', 'noun-preposition', 'adjective-preposition');
  CREATE TYPE "public"."enum__words_v_version_collocations_grammatical_case" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum__words_v_version_collocations_example_kind" AS ENUM('learner-sentence', 'dictionary-example', 'film-tv-line', 'news-sentence');
  CREATE TYPE "public"."enum__words_v_version_collocations_fixed" AS ENUM('verb-prepositions', 'fixed-prepositions');
  CREATE TYPE "public"."enum__words_v_version_collocations_fixed_case" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum__words_v_version_word_family_word_type" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'interjection', 'pronoun', 'numeral', 'article-determiner', 'preposition-contraction', 'particle');
  CREATE TYPE "public"."enum__words_v_version_word_family_relation" AS ENUM('base', 'base-of-base', 'derived', 'derived-of-derived', 'sibling', 'related');
  CREATE TYPE "public"."enum__words_v_version_compounds_word_type" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'interjection', 'pronoun', 'numeral', 'article-determiner', 'preposition-contraction', 'particle');
  CREATE TYPE "public"."enum__words_v_version_compounds_position" AS ENUM('first', 'middle', 'last');
  CREATE TYPE "public"."enum__words_v_version_word_parts_word_type" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'interjection', 'pronoun', 'numeral', 'article-determiner', 'preposition-contraction', 'particle');
  CREATE TYPE "public"."enum__words_v_version_word_parts_kind" AS ENUM('compound', 'derivation', 'conversion');
  CREATE TYPE "public"."enum__words_v_version_word_parts_role" AS ENUM('part', 'prefix', 'suffix', 'linking');
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'topic-tags' BEFORE 'words';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'topic-tags' BEFORE 'words';
  CREATE TABLE "words_fixed_prepositions" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"preposition" varchar,
  	"grammatical_case" "enum_words_fixed_prepositions_grammatical_case",
  	"confidence" "enum_words_fixed_prepositions_confidence",
  	"display" varchar,
  	"english" varchar,
  	"example_german_sentence" varchar,
  	"example_english_translation" varchar,
  	"example_kind" "enum_words_fixed_prepositions_example_kind",
  	"example_link" varchar,
  	"example_words" jsonb,
  	"note" varchar,
  	"measures_count" numeric,
  	"measures_object_count" numeric,
  	"measures_share" numeric,
  	"measures_lift" numeric,
  	"measures_case_share" numeric
  );
  
  CREATE TABLE "words_collocations" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"partner" varchar,
  	"partner_word_type" "enum_words_collocations_partner_word_type",
  	"pattern" "enum_words_collocations_pattern",
  	"partner_word" varchar,
  	"preposition" varchar,
  	"grammatical_case" "enum_words_collocations_grammatical_case",
  	"phrase" varchar,
  	"example_german_sentence" varchar,
  	"example_english_translation" varchar,
  	"example_kind" "enum_words_collocations_example_kind",
  	"example_link" varchar,
  	"example_words" jsonb,
  	"fixed" "enum_words_collocations_fixed",
  	"fixed_case" "enum_words_collocations_fixed_case",
  	"weak" boolean DEFAULT false,
  	"measures_score" numeric,
  	"measures_count" numeric,
  	"measures_case_share" numeric,
  	"measures_leipzig_score" numeric
  );
  
  CREATE TABLE "words_word_family" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"lemma" varchar,
  	"word_type" "enum_words_word_family_word_type",
  	"relation" "enum_words_word_family_relation",
  	"distance" numeric,
  	"via" varchar,
  	"member_word" varchar
  );
  
  CREATE TABLE "words_compounds" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"lemma" varchar,
  	"word_type" "enum_words_compounds_word_type",
  	"position" "enum_words_compounds_position",
  	"linking" varchar,
  	"compound_word" varchar
  );
  
  CREATE TABLE "words_word_parts" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"form" varchar,
  	"lemma" varchar,
  	"word_type" "enum_words_word_parts_word_type",
  	"kind" "enum_words_word_parts_kind",
  	"role" "enum_words_word_parts_role",
  	"part_word" varchar
  );
  
  CREATE TABLE "_words_v_version_fixed_prepositions" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"preposition" varchar,
  	"grammatical_case" "enum__words_v_version_fixed_prepositions_grammatical_case",
  	"confidence" "enum__words_v_version_fixed_prepositions_confidence",
  	"display" varchar,
  	"english" varchar,
  	"example_german_sentence" varchar,
  	"example_english_translation" varchar,
  	"example_kind" "enum__words_v_version_fixed_prepositions_example_kind",
  	"example_link" varchar,
  	"example_words" jsonb,
  	"note" varchar,
  	"measures_count" numeric,
  	"measures_object_count" numeric,
  	"measures_share" numeric,
  	"measures_lift" numeric,
  	"measures_case_share" numeric,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_words_v_version_collocations" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"partner" varchar,
  	"partner_word_type" "enum__words_v_version_collocations_partner_word_type",
  	"pattern" "enum__words_v_version_collocations_pattern",
  	"partner_word" varchar,
  	"preposition" varchar,
  	"grammatical_case" "enum__words_v_version_collocations_grammatical_case",
  	"phrase" varchar,
  	"example_german_sentence" varchar,
  	"example_english_translation" varchar,
  	"example_kind" "enum__words_v_version_collocations_example_kind",
  	"example_link" varchar,
  	"example_words" jsonb,
  	"fixed" "enum__words_v_version_collocations_fixed",
  	"fixed_case" "enum__words_v_version_collocations_fixed_case",
  	"weak" boolean DEFAULT false,
  	"measures_score" numeric,
  	"measures_count" numeric,
  	"measures_case_share" numeric,
  	"measures_leipzig_score" numeric,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_words_v_version_word_family" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"lemma" varchar,
  	"word_type" "enum__words_v_version_word_family_word_type",
  	"relation" "enum__words_v_version_word_family_relation",
  	"distance" numeric,
  	"via" varchar,
  	"member_word" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_words_v_version_compounds" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"lemma" varchar,
  	"word_type" "enum__words_v_version_compounds_word_type",
  	"position" "enum__words_v_version_compounds_position",
  	"linking" varchar,
  	"compound_word" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_words_v_version_word_parts" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"form" varchar,
  	"lemma" varchar,
  	"word_type" "enum__words_v_version_word_parts_word_type",
  	"kind" "enum__words_v_version_word_parts_kind",
  	"role" "enum__words_v_version_word_parts_role",
  	"part_word" varchar,
  	"_uuid" varchar
  );
  
  ALTER TABLE "topic_tags" ADD COLUMN "english_name" varchar;
  ALTER TABLE "topic_tags" ADD COLUMN "lifecycle_status" "enum_topic_tags_lifecycle_status" DEFAULT 'active';
  ALTER TABLE "topic_tags" ADD COLUMN "import_key" varchar;
  ALTER TABLE "topic_tags" ADD COLUMN "import_fingerprint" varchar;
  ALTER TABLE "topic_tags" ADD COLUMN "import_fingerprint_fields" jsonb;
  ALTER TABLE "topic_tags" ADD COLUMN "edited" boolean DEFAULT false;
  ALTER TABLE "topic_tags" ADD COLUMN "open_import_conflict" boolean DEFAULT false;
  ALTER TABLE "topic_tags" ADD COLUMN "archived_by_import" boolean DEFAULT false;
  ALTER TABLE "_topic_tags_v" ADD COLUMN "version_english_name" varchar;
  ALTER TABLE "_topic_tags_v" ADD COLUMN "version_lifecycle_status" "enum__topic_tags_v_version_lifecycle_status" DEFAULT 'active';
  ALTER TABLE "_topic_tags_v" ADD COLUMN "version_import_key" varchar;
  ALTER TABLE "_topic_tags_v" ADD COLUMN "version_import_fingerprint" varchar;
  ALTER TABLE "_topic_tags_v" ADD COLUMN "version_import_fingerprint_fields" jsonb;
  ALTER TABLE "_topic_tags_v" ADD COLUMN "version_edited" boolean DEFAULT false;
  ALTER TABLE "_topic_tags_v" ADD COLUMN "version_open_import_conflict" boolean DEFAULT false;
  ALTER TABLE "_topic_tags_v" ADD COLUMN "version_archived_by_import" boolean DEFAULT false;
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "topic_tags_id" integer;
  ALTER TABLE "words_fixed_prepositions" ADD CONSTRAINT "words_fixed_prepositions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_collocations" ADD CONSTRAINT "words_collocations_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_word_family" ADD CONSTRAINT "words_word_family_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_compounds" ADD CONSTRAINT "words_compounds_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_word_parts" ADD CONSTRAINT "words_word_parts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_fixed_prepositions" ADD CONSTRAINT "_words_v_version_fixed_prepositions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_collocations" ADD CONSTRAINT "_words_v_version_collocations_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_word_family" ADD CONSTRAINT "_words_v_version_word_family_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_compounds" ADD CONSTRAINT "_words_v_version_compounds_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_word_parts" ADD CONSTRAINT "_words_v_version_word_parts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "words_fixed_prepositions_order_idx" ON "words_fixed_prepositions" USING btree ("_order");
  CREATE INDEX "words_fixed_prepositions_parent_id_idx" ON "words_fixed_prepositions" USING btree ("_parent_id");
  CREATE INDEX "words_collocations_order_idx" ON "words_collocations" USING btree ("_order");
  CREATE INDEX "words_collocations_parent_id_idx" ON "words_collocations" USING btree ("_parent_id");
  CREATE INDEX "words_word_family_order_idx" ON "words_word_family" USING btree ("_order");
  CREATE INDEX "words_word_family_parent_id_idx" ON "words_word_family" USING btree ("_parent_id");
  CREATE INDEX "words_compounds_order_idx" ON "words_compounds" USING btree ("_order");
  CREATE INDEX "words_compounds_parent_id_idx" ON "words_compounds" USING btree ("_parent_id");
  CREATE INDEX "words_word_parts_order_idx" ON "words_word_parts" USING btree ("_order");
  CREATE INDEX "words_word_parts_parent_id_idx" ON "words_word_parts" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_fixed_prepositions_order_idx" ON "_words_v_version_fixed_prepositions" USING btree ("_order");
  CREATE INDEX "_words_v_version_fixed_prepositions_parent_id_idx" ON "_words_v_version_fixed_prepositions" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_collocations_order_idx" ON "_words_v_version_collocations" USING btree ("_order");
  CREATE INDEX "_words_v_version_collocations_parent_id_idx" ON "_words_v_version_collocations" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_word_family_order_idx" ON "_words_v_version_word_family" USING btree ("_order");
  CREATE INDEX "_words_v_version_word_family_parent_id_idx" ON "_words_v_version_word_family" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_compounds_order_idx" ON "_words_v_version_compounds" USING btree ("_order");
  CREATE INDEX "_words_v_version_compounds_parent_id_idx" ON "_words_v_version_compounds" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_word_parts_order_idx" ON "_words_v_version_word_parts" USING btree ("_order");
  CREATE INDEX "_words_v_version_word_parts_parent_id_idx" ON "_words_v_version_word_parts" USING btree ("_parent_id");
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_topic_tags_fk" FOREIGN KEY ("topic_tags_id") REFERENCES "public"."topic_tags"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "topic_tags_lifecycle_status_idx" ON "topic_tags" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "topic_tags_import_key_idx" ON "topic_tags" USING btree ("import_key");
  CREATE INDEX "topic_tags_edited_idx" ON "topic_tags" USING btree ("edited");
  CREATE INDEX "topic_tags_open_import_conflict_idx" ON "topic_tags" USING btree ("open_import_conflict");
  CREATE INDEX "_topic_tags_v_version_version_lifecycle_status_idx" ON "_topic_tags_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_topic_tags_v_version_version_import_key_idx" ON "_topic_tags_v" USING btree ("version_import_key");
  CREATE INDEX "_topic_tags_v_version_version_edited_idx" ON "_topic_tags_v" USING btree ("version_edited");
  CREATE INDEX "_topic_tags_v_version_version_open_import_conflict_idx" ON "_topic_tags_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "import_conflicts_rels_topic_tags_id_idx" ON "import_conflicts_rels" USING btree ("topic_tags_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "words_fixed_prepositions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "words_collocations" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "words_word_family" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "words_compounds" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "words_word_parts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_words_v_version_fixed_prepositions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_words_v_version_collocations" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_words_v_version_word_family" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_words_v_version_compounds" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_words_v_version_word_parts" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "words_fixed_prepositions" CASCADE;
  DROP TABLE "words_collocations" CASCADE;
  DROP TABLE "words_word_family" CASCADE;
  DROP TABLE "words_compounds" CASCADE;
  DROP TABLE "words_word_parts" CASCADE;
  DROP TABLE "_words_v_version_fixed_prepositions" CASCADE;
  DROP TABLE "_words_v_version_collocations" CASCADE;
  DROP TABLE "_words_v_version_word_family" CASCADE;
  DROP TABLE "_words_v_version_compounds" CASCADE;
  DROP TABLE "_words_v_version_word_parts" CASCADE;
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT "import_conflicts_rels_topic_tags_fk";
  
  -- The topic links the import wrote (a word whose fingerprint covers them, to a Wörter topic): a topic link isn't the earlier import's, so kept they would make the word look edited when the migration runs again.
  DELETE FROM "words_rels" WHERE "path" = 'topicTags' AND "topic_tags_id" IN (SELECT "id" FROM "topic_tags" WHERE "import_key" IS NOT NULL) AND "parent_id" IN (SELECT "id" FROM "words" WHERE "import_fingerprint_fields" @> '["topicTags"]'::jsonb);
  DELETE FROM "_words_v_rels" WHERE "path" = 'version.topicTags' AND "topic_tags_id" IN (SELECT "id" FROM "topic_tags" WHERE "import_key" IS NOT NULL) AND "parent_id" IN (SELECT "id" FROM "_words_v" WHERE "version_import_fingerprint_fields" @> '["topicTags"]'::jsonb);
  -- A word's fingerprint covers its relations: cleared, the import before #25 adopts each unedited word again (it matches Wörter) instead of counting it edited.
  UPDATE "words" SET "import_fingerprint" = NULL, "import_fingerprint_fields" = NULL;
  UPDATE "_words_v" SET "version_import_fingerprint" = NULL, "version_import_fingerprint_fields" = NULL;
  -- Rows that name topic tags go before the enums shrink (the tags themselves stay, without their import fields).
  DELETE FROM "import_runs_counts" WHERE "collection"::text = 'topic-tags';
  DELETE FROM "import_conflicts" WHERE "collection"::text = 'topic-tags';
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_counts_collection";
  CREATE TYPE "public"."enum_import_runs_counts_collection" AS ENUM('gender-rules', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'examples', 'reading-pool', 'graded-input-links', 'phrases', 'cefr-milestones');
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_counts_collection" USING "collection"::"public"."enum_import_runs_counts_collection";
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('gender-rules', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'examples', 'reading-pool', 'graded-input-links', 'phrases');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "topic_tags_lifecycle_status_idx";
  DROP INDEX "topic_tags_import_key_idx";
  DROP INDEX "topic_tags_edited_idx";
  DROP INDEX "topic_tags_open_import_conflict_idx";
  DROP INDEX "_topic_tags_v_version_version_lifecycle_status_idx";
  DROP INDEX "_topic_tags_v_version_version_import_key_idx";
  DROP INDEX "_topic_tags_v_version_version_edited_idx";
  DROP INDEX "_topic_tags_v_version_version_open_import_conflict_idx";
  DROP INDEX "import_conflicts_rels_topic_tags_id_idx";
  ALTER TABLE "topic_tags" DROP COLUMN "english_name";
  ALTER TABLE "topic_tags" DROP COLUMN "lifecycle_status";
  ALTER TABLE "topic_tags" DROP COLUMN "import_key";
  ALTER TABLE "topic_tags" DROP COLUMN "import_fingerprint";
  ALTER TABLE "topic_tags" DROP COLUMN "import_fingerprint_fields";
  ALTER TABLE "topic_tags" DROP COLUMN "edited";
  ALTER TABLE "topic_tags" DROP COLUMN "open_import_conflict";
  ALTER TABLE "topic_tags" DROP COLUMN "archived_by_import";
  ALTER TABLE "_topic_tags_v" DROP COLUMN "version_english_name";
  ALTER TABLE "_topic_tags_v" DROP COLUMN "version_lifecycle_status";
  ALTER TABLE "_topic_tags_v" DROP COLUMN "version_import_key";
  ALTER TABLE "_topic_tags_v" DROP COLUMN "version_import_fingerprint";
  ALTER TABLE "_topic_tags_v" DROP COLUMN "version_import_fingerprint_fields";
  ALTER TABLE "_topic_tags_v" DROP COLUMN "version_edited";
  ALTER TABLE "_topic_tags_v" DROP COLUMN "version_open_import_conflict";
  ALTER TABLE "_topic_tags_v" DROP COLUMN "version_archived_by_import";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "topic_tags_id";
  DROP TYPE "public"."enum_topic_tags_lifecycle_status";
  DROP TYPE "public"."enum__topic_tags_v_version_lifecycle_status";
  DROP TYPE "public"."enum_words_fixed_prepositions_grammatical_case";
  DROP TYPE "public"."enum_words_fixed_prepositions_confidence";
  DROP TYPE "public"."enum_words_fixed_prepositions_example_kind";
  DROP TYPE "public"."enum_words_collocations_partner_word_type";
  DROP TYPE "public"."enum_words_collocations_pattern";
  DROP TYPE "public"."enum_words_collocations_grammatical_case";
  DROP TYPE "public"."enum_words_collocations_example_kind";
  DROP TYPE "public"."enum_words_collocations_fixed";
  DROP TYPE "public"."enum_words_collocations_fixed_case";
  DROP TYPE "public"."enum_words_word_family_word_type";
  DROP TYPE "public"."enum_words_word_family_relation";
  DROP TYPE "public"."enum_words_compounds_word_type";
  DROP TYPE "public"."enum_words_compounds_position";
  DROP TYPE "public"."enum_words_word_parts_word_type";
  DROP TYPE "public"."enum_words_word_parts_kind";
  DROP TYPE "public"."enum_words_word_parts_role";
  DROP TYPE "public"."enum__words_v_version_fixed_prepositions_grammatical_case";
  DROP TYPE "public"."enum__words_v_version_fixed_prepositions_confidence";
  DROP TYPE "public"."enum__words_v_version_fixed_prepositions_example_kind";
  DROP TYPE "public"."enum__words_v_version_collocations_partner_word_type";
  DROP TYPE "public"."enum__words_v_version_collocations_pattern";
  DROP TYPE "public"."enum__words_v_version_collocations_grammatical_case";
  DROP TYPE "public"."enum__words_v_version_collocations_example_kind";
  DROP TYPE "public"."enum__words_v_version_collocations_fixed";
  DROP TYPE "public"."enum__words_v_version_collocations_fixed_case";
  DROP TYPE "public"."enum__words_v_version_word_family_word_type";
  DROP TYPE "public"."enum__words_v_version_word_family_relation";
  DROP TYPE "public"."enum__words_v_version_compounds_word_type";
  DROP TYPE "public"."enum__words_v_version_compounds_position";
  DROP TYPE "public"."enum__words_v_version_word_parts_word_type";
  DROP TYPE "public"."enum__words_v_version_word_parts_kind";
  DROP TYPE "public"."enum__words_v_version_word_parts_role";`)
}
