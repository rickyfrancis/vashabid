import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Issue 16: the word identity model.
 *
 * Hand-edited from the generated drop-and-add so stored content survives:
 * - the old `lemma` column (with article) is renamed to `headword`, and a new
 *   bare `lemma` is backfilled from it with a leading der/die/das stripped;
 * - the single `register` moves into the many-valued usage labels
 *   (neutral → none, informal → colloquial, rude → vulgar, poetic → literary,
 *   academic/official → formal; formal, slang and archaic stay);
 * - the word types become Wörter's 12 parts of speech. A current word typed
 *   `phrase` or `idiom` stops the migration (phrases get their own collection
 *   later; nothing is dropped silently). Old version rows with those types
 *   lose only their word type;
 * - `usefulness_score` is dropped.
 * `down` reverses each step; usage labels without a register equivalent fall
 * back to neutral and the usefulness score comes back empty.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$
  BEGIN
    IF EXISTS (SELECT 1 FROM "words" WHERE "word_type"::text IN ('phrase', 'idiom')) THEN
      RAISE EXCEPTION 'Words typed phrase or idiom exist. Change their word type or delete them before migrating: phrases are no longer a word type.';
    END IF;
  END $$;

  CREATE TYPE "public"."enum_words_usage_labels" AS ENUM('vulgar', 'offensive', 'derogatory', 'impolite', 'slang', 'colloquial', 'euphemistic', 'humorous', 'formal', 'literary', 'outdated', 'archaic', 'historical', 'rare', 'figurative', 'austrian', 'swiss', 'regional', 'regional-gdr');
  CREATE TYPE "public"."enum__words_v_version_usage_labels" AS ENUM('vulgar', 'offensive', 'derogatory', 'impolite', 'slang', 'colloquial', 'euphemistic', 'humorous', 'formal', 'literary', 'outdated', 'archaic', 'historical', 'rare', 'figurative', 'austrian', 'swiss', 'regional', 'regional-gdr');
  CREATE TABLE "words_usage_labels" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_words_usage_labels",
  	"id" serial PRIMARY KEY NOT NULL
  );

  CREATE TABLE "_words_v_version_usage_labels" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__words_v_version_usage_labels",
  	"id" serial PRIMARY KEY NOT NULL
  );

  ALTER TABLE "words_usage_labels" ADD CONSTRAINT "words_usage_labels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_usage_labels" ADD CONSTRAINT "_words_v_version_usage_labels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "words_usage_labels_order_idx" ON "words_usage_labels" USING btree ("order");
  CREATE INDEX "words_usage_labels_parent_idx" ON "words_usage_labels" USING btree ("parent_id");
  CREATE INDEX "_words_v_version_usage_labels_order_idx" ON "_words_v_version_usage_labels" USING btree ("order");
  CREATE INDEX "_words_v_version_usage_labels_parent_idx" ON "_words_v_version_usage_labels" USING btree ("parent_id");

  INSERT INTO "words_usage_labels" ("order", "parent_id", "value")
  SELECT 1, "id", (CASE "register"::text
      WHEN 'formal' THEN 'formal'
      WHEN 'informal' THEN 'colloquial'
      WHEN 'slang' THEN 'slang'
      WHEN 'academic' THEN 'formal'
      WHEN 'official' THEN 'formal'
      WHEN 'rude' THEN 'vulgar'
      WHEN 'poetic' THEN 'literary'
      WHEN 'archaic' THEN 'archaic'
    END)::"enum_words_usage_labels"
  FROM "words"
  WHERE "register" IS NOT NULL AND "register"::text <> 'neutral';

  INSERT INTO "_words_v_version_usage_labels" ("order", "parent_id", "value")
  SELECT 1, "id", (CASE "version_register"::text
      WHEN 'formal' THEN 'formal'
      WHEN 'informal' THEN 'colloquial'
      WHEN 'slang' THEN 'slang'
      WHEN 'academic' THEN 'formal'
      WHEN 'official' THEN 'formal'
      WHEN 'rude' THEN 'vulgar'
      WHEN 'poetic' THEN 'literary'
      WHEN 'archaic' THEN 'archaic'
    END)::"enum__words_v_version_usage_labels"
  FROM "_words_v"
  WHERE "version_register" IS NOT NULL AND "version_register"::text <> 'neutral';

  ALTER TABLE "words" ALTER COLUMN "word_type" SET DATA TYPE text;
  DROP TYPE "public"."enum_words_word_type";
  CREATE TYPE "public"."enum_words_word_type" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'interjection', 'pronoun', 'numeral', 'article-determiner', 'preposition-contraction', 'particle');
  ALTER TABLE "words" ALTER COLUMN "word_type" SET DATA TYPE "public"."enum_words_word_type" USING "word_type"::"public"."enum_words_word_type";
  ALTER TABLE "_words_v" ALTER COLUMN "version_word_type" SET DATA TYPE text;
  UPDATE "_words_v" SET "version_word_type" = NULL WHERE "version_word_type" IN ('phrase', 'idiom');
  DROP TYPE "public"."enum__words_v_version_word_type";
  CREATE TYPE "public"."enum__words_v_version_word_type" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'interjection', 'pronoun', 'numeral', 'article-determiner', 'preposition-contraction', 'particle');
  ALTER TABLE "_words_v" ALTER COLUMN "version_word_type" SET DATA TYPE "public"."enum__words_v_version_word_type" USING "version_word_type"::"public"."enum__words_v_version_word_type";

  ALTER TABLE "words" RENAME COLUMN "lemma" TO "headword";
  ALTER TABLE "_words_v" RENAME COLUMN "version_lemma" TO "version_headword";
  ALTER INDEX "words_lemma_idx" RENAME TO "words_headword_idx";
  ALTER INDEX "_words_v_version_version_lemma_idx" RENAME TO "_words_v_version_version_headword_idx";
  ALTER TABLE "words" ADD COLUMN "lemma" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_lemma" varchar;
  UPDATE "words" SET "lemma" = regexp_replace("headword", '^[[:space:]]*(der|die|das)[[:space:]]+', '', 'i') WHERE "headword" IS NOT NULL;
  UPDATE "_words_v" SET "version_lemma" = regexp_replace("version_headword", '^[[:space:]]*(der|die|das)[[:space:]]+', '', 'i') WHERE "version_headword" IS NOT NULL;
  CREATE INDEX "words_lemma_idx" ON "words" USING btree ("lemma");
  CREATE INDEX "_words_v_version_version_lemma_idx" ON "_words_v" USING btree ("version_lemma");

  ALTER TABLE "words" DROP COLUMN "register";
  ALTER TABLE "words" DROP COLUMN "usefulness_score";
  ALTER TABLE "_words_v" DROP COLUMN "version_register";
  ALTER TABLE "_words_v" DROP COLUMN "version_usefulness_score";
  DROP TYPE "public"."enum_words_register";
  DROP TYPE "public"."enum__words_v_version_register";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DO $$
  BEGIN
    IF EXISTS (SELECT 1 FROM "words" WHERE "word_type"::text IN ('interjection', 'pronoun', 'numeral', 'article-determiner', 'preposition-contraction', 'particle')) THEN
      RAISE EXCEPTION 'Words typed with one of Wörter''s new parts of speech exist. Change their word type or delete them before migrating down.';
    END IF;
  END $$;

  CREATE TYPE "public"."enum_words_register" AS ENUM('neutral', 'formal', 'informal', 'slang', 'academic', 'official', 'rude', 'poetic', 'archaic');
  CREATE TYPE "public"."enum__words_v_version_register" AS ENUM('neutral', 'formal', 'informal', 'slang', 'academic', 'official', 'rude', 'poetic', 'archaic');
  ALTER TABLE "words" ADD COLUMN "register" "enum_words_register" DEFAULT 'neutral';
  ALTER TABLE "words" ADD COLUMN "usefulness_score" numeric;
  ALTER TABLE "_words_v" ADD COLUMN "version_register" "enum__words_v_version_register" DEFAULT 'neutral';
  ALTER TABLE "_words_v" ADD COLUMN "version_usefulness_score" numeric;

  UPDATE "words" SET "register" = COALESCE((
    SELECT CASE label."value"::text
        WHEN 'colloquial' THEN 'informal'
        WHEN 'vulgar' THEN 'rude'
        WHEN 'literary' THEN 'poetic'
        WHEN 'formal' THEN 'formal'
        WHEN 'slang' THEN 'slang'
        WHEN 'archaic' THEN 'archaic'
      END
    FROM "words_usage_labels" label
    WHERE label."parent_id" = "words"."id"
      AND label."value"::text IN ('colloquial', 'vulgar', 'literary', 'formal', 'slang', 'archaic')
    ORDER BY label."order"
    LIMIT 1
  ), 'neutral')::"enum_words_register";

  UPDATE "_words_v" SET "version_register" = COALESCE((
    SELECT CASE label."value"::text
        WHEN 'colloquial' THEN 'informal'
        WHEN 'vulgar' THEN 'rude'
        WHEN 'literary' THEN 'poetic'
        WHEN 'formal' THEN 'formal'
        WHEN 'slang' THEN 'slang'
        WHEN 'archaic' THEN 'archaic'
      END
    FROM "_words_v_version_usage_labels" label
    WHERE label."parent_id" = "_words_v"."id"
      AND label."value"::text IN ('colloquial', 'vulgar', 'literary', 'formal', 'slang', 'archaic')
    ORDER BY label."order"
    LIMIT 1
  ), 'neutral')::"enum__words_v_version_register";

  ALTER TABLE "words_usage_labels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_words_v_version_usage_labels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "words_usage_labels" CASCADE;
  DROP TABLE "_words_v_version_usage_labels" CASCADE;
  DROP TYPE "public"."enum_words_usage_labels";
  DROP TYPE "public"."enum__words_v_version_usage_labels";

  ALTER TABLE "words" ALTER COLUMN "word_type" SET DATA TYPE text;
  DROP TYPE "public"."enum_words_word_type";
  CREATE TYPE "public"."enum_words_word_type" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'phrase', 'idiom');
  ALTER TABLE "words" ALTER COLUMN "word_type" SET DATA TYPE "public"."enum_words_word_type" USING "word_type"::"public"."enum_words_word_type";
  ALTER TABLE "_words_v" ALTER COLUMN "version_word_type" SET DATA TYPE text;
  UPDATE "_words_v" SET "version_word_type" = NULL WHERE "version_word_type" IN ('interjection', 'pronoun', 'numeral', 'article-determiner', 'preposition-contraction', 'particle');
  DROP TYPE "public"."enum__words_v_version_word_type";
  CREATE TYPE "public"."enum__words_v_version_word_type" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'phrase', 'idiom');
  ALTER TABLE "_words_v" ALTER COLUMN "version_word_type" SET DATA TYPE "public"."enum__words_v_version_word_type" USING "version_word_type"::"public"."enum__words_v_version_word_type";

  DROP INDEX "words_lemma_idx";
  DROP INDEX "_words_v_version_version_lemma_idx";
  ALTER TABLE "words" DROP COLUMN "lemma";
  ALTER TABLE "_words_v" DROP COLUMN "version_lemma";
  ALTER TABLE "words" RENAME COLUMN "headword" TO "lemma";
  ALTER TABLE "_words_v" RENAME COLUMN "version_headword" TO "version_lemma";
  ALTER INDEX "words_headword_idx" RENAME TO "words_lemma_idx";
  ALTER INDEX "_words_v_version_version_headword_idx" RENAME TO "_words_v_version_version_lemma_idx";`)
}
