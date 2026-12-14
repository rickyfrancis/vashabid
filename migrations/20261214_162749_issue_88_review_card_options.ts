import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_review_cards_gapped" AS ENUM('word', 'partner');
  CREATE TYPE "public"."enum_review_cards_last_rating" AS ENUM('again', 'hard', 'good', 'easy');
  ALTER TYPE "public"."enum_review_cards_card_type" ADD VALUE 'collocation';
  DROP INDEX "learner_word_cardType_idx";
  ALTER TABLE "learner_profiles" ADD COLUMN "shared_sentence_cards" boolean DEFAULT false;
  ALTER TABLE "learner_profiles" ADD COLUMN "collocation_cards" boolean DEFAULT false;
  ALTER TABLE "learner_profiles" ADD COLUMN "daily_new_collocation_card_limit" numeric DEFAULT 5;
  ALTER TABLE "review_cards" ADD COLUMN "partner_id" integer;
  ALTER TABLE "review_cards" ADD COLUMN "gapped" "enum_review_cards_gapped";
  ALTER TABLE "review_cards" ADD COLUMN "last_example_id" integer;
  ALTER TABLE "review_cards" ADD COLUMN "last_rating" "enum_review_cards_last_rating";
  ALTER TABLE "review_logs" ADD COLUMN "example_id" integer;
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_partner_id_words_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_last_example_id_examples_id_fk" FOREIGN KEY ("last_example_id") REFERENCES "public"."examples"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_example_id_examples_id_fk" FOREIGN KEY ("example_id") REFERENCES "public"."examples"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "review_cards_partner_idx" ON "review_cards" USING btree ("partner_id");
  CREATE INDEX "review_cards_last_example_idx" ON "review_cards" USING btree ("last_example_id");
  CREATE UNIQUE INDEX "review_cards_word_card_unique" ON "review_cards" USING btree ("learner_id","word_id","card_type") WHERE "review_cards"."card_type" IN ('meaning', 'gender-and-plural', 'principal-parts');
  CREATE UNIQUE INDEX "review_cards_pair_unique" ON "review_cards" USING btree ("learner_id","word_id","partner_id") WHERE "review_cards"."card_type" NOT IN ('meaning', 'gender-and-plural', 'principal-parts');
  CREATE INDEX "review_logs_example_idx" ON "review_logs" USING btree ("example_id");
  CREATE INDEX "examples_token_links_gin" ON "examples" USING gin ("token_links" jsonb_path_ops);`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Collocation cards (and their review log) can't outlive the card type, and
  // the partial indexes name the card type: both go before it is narrowed.
  await db.execute(sql`
   DELETE FROM "review_logs" WHERE "card_id" IN (SELECT "id" FROM "review_cards" WHERE "card_type" = 'collocation');
  DELETE FROM "review_cards" WHERE "card_type" = 'collocation';
  DROP INDEX "review_cards_word_card_unique";
  DROP INDEX "review_cards_pair_unique";
  ALTER TABLE "review_cards" DROP CONSTRAINT "review_cards_partner_id_words_id_fk";
  
  ALTER TABLE "review_cards" DROP CONSTRAINT "review_cards_last_example_id_examples_id_fk";
  
  ALTER TABLE "review_logs" DROP CONSTRAINT "review_logs_example_id_examples_id_fk";
  
  ALTER TABLE "review_cards" ALTER COLUMN "card_type" SET DATA TYPE text;
  DROP TYPE "public"."enum_review_cards_card_type";
  CREATE TYPE "public"."enum_review_cards_card_type" AS ENUM('meaning', 'gender-and-plural', 'principal-parts');
  ALTER TABLE "review_cards" ALTER COLUMN "card_type" SET DATA TYPE "public"."enum_review_cards_card_type" USING "card_type"::"public"."enum_review_cards_card_type";
  DROP INDEX "review_cards_partner_idx";
  DROP INDEX "review_cards_last_example_idx";
  DROP INDEX "review_logs_example_idx";
  DROP INDEX "examples_token_links_gin";
  CREATE UNIQUE INDEX "learner_word_cardType_idx" ON "review_cards" USING btree ("learner_id","word_id","card_type");
  ALTER TABLE "learner_profiles" DROP COLUMN "shared_sentence_cards";
  ALTER TABLE "learner_profiles" DROP COLUMN "collocation_cards";
  ALTER TABLE "learner_profiles" DROP COLUMN "daily_new_collocation_card_limit";
  ALTER TABLE "review_cards" DROP COLUMN "partner_id";
  ALTER TABLE "review_cards" DROP COLUMN "gapped";
  ALTER TABLE "review_cards" DROP COLUMN "last_example_id";
  ALTER TABLE "review_cards" DROP COLUMN "last_rating";
  ALTER TABLE "review_logs" DROP COLUMN "example_id";
  DROP TYPE "public"."enum_review_cards_gapped";
  DROP TYPE "public"."enum_review_cards_last_rating";`)
}
