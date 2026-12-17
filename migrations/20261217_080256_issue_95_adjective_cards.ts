import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "review_cards" ADD COLUMN "adjective_id" integer;
  ALTER TABLE "review_logs" ADD COLUMN "adjective_id" integer;
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_adjective_id_words_id_fk" FOREIGN KEY ("adjective_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_adjective_id_words_id_fk" FOREIGN KEY ("adjective_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "review_cards_adjective_idx" ON "review_cards" USING btree ("adjective_id");
  CREATE INDEX "review_logs_adjective_idx" ON "review_logs" USING btree ("adjective_id");
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_adjective_check" CHECK (COALESCE(starts_with("review_cards"."pattern", 'adjective:'), false) = ("review_cards"."adjective_id" IS NOT NULL));
  ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_adjective_check" CHECK (COALESCE(starts_with("review_logs"."pattern", 'adjective:'), false) = ("review_logs"."adjective_id" IS NOT NULL));`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // A card that asks for an adjective's ending can't be asked without its
  // adjective: it goes, with its answers. Article pattern cards stay.
  await db.execute(sql`
   DELETE FROM "review_logs" WHERE "card_id" IN (SELECT "id" FROM "review_cards" WHERE "adjective_id" IS NOT NULL);
  DELETE FROM "review_cards" WHERE "adjective_id" IS NOT NULL;
  ALTER TABLE "review_cards" DROP CONSTRAINT "review_cards_adjective_check";
  ALTER TABLE "review_logs" DROP CONSTRAINT "review_logs_adjective_check";
  ALTER TABLE "review_cards" DROP CONSTRAINT "review_cards_adjective_id_words_id_fk";
  ALTER TABLE "review_logs" DROP CONSTRAINT "review_logs_adjective_id_words_id_fk";
  DROP INDEX "review_cards_adjective_idx";
  DROP INDEX "review_logs_adjective_idx";
  ALTER TABLE "review_cards" DROP COLUMN "adjective_id";
  ALTER TABLE "review_logs" DROP COLUMN "adjective_id";`)
}
