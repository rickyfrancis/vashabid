import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_review_cards_card_type" ADD VALUE 'pattern';
  ALTER TABLE "review_cards" ALTER COLUMN "word_id" DROP NOT NULL;
  ALTER TABLE "review_logs" ALTER COLUMN "word_id" DROP NOT NULL;
  ALTER TABLE "review_cards" ADD COLUMN "pattern" varchar;
  ALTER TABLE "review_cards" ADD COLUMN "noun_id" integer;
  ALTER TABLE "review_logs" ADD COLUMN "pattern" varchar;
  ALTER TABLE "review_logs" ADD COLUMN "noun_id" integer;
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_noun_id_words_id_fk" FOREIGN KEY ("noun_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_noun_id_words_id_fk" FOREIGN KEY ("noun_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "review_cards_noun_idx" ON "review_cards" USING btree ("noun_id");
  CREATE UNIQUE INDEX "review_cards_pattern_unique" ON "review_cards" USING btree ("learner_id","pattern") WHERE "review_cards"."pattern" IS NOT NULL;
  CREATE INDEX "review_logs_noun_idx" ON "review_logs" USING btree ("noun_id");
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_word_or_pattern_check" CHECK (CASE WHEN "review_cards"."card_type"::text = 'pattern' THEN "review_cards"."word_id" IS NULL AND "review_cards"."pattern" IS NOT NULL AND "review_cards"."noun_id" IS NOT NULL ELSE "review_cards"."word_id" IS NOT NULL AND "review_cards"."pattern" IS NULL AND "review_cards"."noun_id" IS NULL END);
  ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_word_or_pattern_check" CHECK (CASE WHEN "review_logs"."pattern" IS NULL THEN "review_logs"."word_id" IS NOT NULL AND "review_logs"."noun_id" IS NULL ELSE "review_logs"."word_id" IS NULL AND "review_logs"."noun_id" IS NOT NULL END);`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Pattern cards (and their review log) can't outlive the card type or the
  // word's NOT NULL, and every partial unique index of the other cards names
  // the card type: all go before it is narrowed, and the indexes come back after.
  await db.execute(sql`
   ALTER TABLE "review_cards" DROP CONSTRAINT "review_cards_word_or_pattern_check";
  ALTER TABLE "review_logs" DROP CONSTRAINT "review_logs_word_or_pattern_check";
  DELETE FROM "review_logs" WHERE "card_id" IN (SELECT "id" FROM "review_cards" WHERE "pattern" IS NOT NULL);
  DELETE FROM "review_cards" WHERE "pattern" IS NOT NULL;
  DROP INDEX "review_cards_pattern_unique";
  DROP INDEX "review_cards_form_card_unique";
  DROP INDEX "review_cards_word_card_unique";
  DROP INDEX "review_cards_pair_unique";
  ALTER TABLE "review_cards" ALTER COLUMN "card_type" SET DATA TYPE text;
  DROP TYPE "public"."enum_review_cards_card_type";
  CREATE TYPE "public"."enum_review_cards_card_type" AS ENUM('meaning', 'gender-and-plural', 'principal-parts', 'collocation', 'present-forms');
  ALTER TABLE "review_cards" ALTER COLUMN "card_type" SET DATA TYPE "public"."enum_review_cards_card_type" USING "card_type"::"public"."enum_review_cards_card_type";
  CREATE UNIQUE INDEX "review_cards_word_card_unique" ON "review_cards" USING btree ("learner_id","word_id","card_type") WHERE "review_cards"."card_type" IN ('meaning', 'gender-and-plural', 'principal-parts');
  CREATE UNIQUE INDEX "review_cards_pair_unique" ON "review_cards" USING btree ("learner_id","word_id","partner_id") WHERE "review_cards"."card_type" NOT IN ('meaning', 'gender-and-plural', 'principal-parts');
  CREATE UNIQUE INDEX "review_cards_form_card_unique" ON "review_cards" USING btree ("learner_id","word_id","card_type") WHERE "review_cards"."card_type" NOT IN ('meaning', 'gender-and-plural', 'principal-parts', 'collocation');
  ALTER TABLE "review_cards" ALTER COLUMN "word_id" SET NOT NULL;
  ALTER TABLE "review_logs" ALTER COLUMN "word_id" SET NOT NULL;
  ALTER TABLE "review_cards" DROP COLUMN "pattern";
  ALTER TABLE "review_cards" DROP COLUMN "noun_id";
  ALTER TABLE "review_logs" DROP COLUMN "pattern";
  ALTER TABLE "review_logs" DROP COLUMN "noun_id";`)
}
