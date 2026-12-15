import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_review_cards_card_type" ADD VALUE 'present-forms';
  ALTER TABLE "learner_profiles" ADD COLUMN "form_cards" boolean DEFAULT false;
  ALTER TABLE "learner_profiles" ADD COLUMN "daily_new_form_card_limit" numeric DEFAULT 5;
  CREATE UNIQUE INDEX "review_cards_form_card_unique" ON "review_cards" USING btree ("learner_id","word_id","card_type") WHERE "review_cards"."card_type" NOT IN ('meaning', 'gender-and-plural', 'principal-parts', 'collocation');`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Form cards (and their review log) can't outlive the card type, and every
  // partial unique index names the card type: all go before it is narrowed,
  // and those of the word and collocation cards come back after.
  await db.execute(sql`
   DELETE FROM "review_logs" WHERE "card_id" IN (SELECT "id" FROM "review_cards" WHERE "card_type" = 'present-forms');
  DELETE FROM "review_cards" WHERE "card_type" = 'present-forms';
  DROP INDEX "review_cards_form_card_unique";
  DROP INDEX "review_cards_word_card_unique";
  DROP INDEX "review_cards_pair_unique";
  ALTER TABLE "review_cards" ALTER COLUMN "card_type" SET DATA TYPE text;
  DROP TYPE "public"."enum_review_cards_card_type";
  CREATE TYPE "public"."enum_review_cards_card_type" AS ENUM('meaning', 'gender-and-plural', 'principal-parts', 'collocation');
  ALTER TABLE "review_cards" ALTER COLUMN "card_type" SET DATA TYPE "public"."enum_review_cards_card_type" USING "card_type"::"public"."enum_review_cards_card_type";
  CREATE UNIQUE INDEX "review_cards_word_card_unique" ON "review_cards" USING btree ("learner_id","word_id","card_type") WHERE "review_cards"."card_type" IN ('meaning', 'gender-and-plural', 'principal-parts');
  CREATE UNIQUE INDEX "review_cards_pair_unique" ON "review_cards" USING btree ("learner_id","word_id","partner_id") WHERE "review_cards"."card_type" NOT IN ('meaning', 'gender-and-plural', 'principal-parts');
  ALTER TABLE "learner_profiles" DROP COLUMN "form_cards";
  ALTER TABLE "learner_profiles" DROP COLUMN "daily_new_form_card_limit";`)
}
