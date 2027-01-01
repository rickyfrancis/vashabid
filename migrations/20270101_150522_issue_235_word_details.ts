import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_words_detailed_word_types" AS ENUM('substantiv', 'verb', 'hilfsverb', 'adjektiv', 'adverb', 'interrogativadverb', 'konjunktionaladverb', 'lokaladverb', 'modaladverb', 'pronominaladverb', 'temporaladverb', 'praeposition', 'postposition', 'kontraktion', 'konjunktion', 'subjunktion', 'interjektion', 'grussformel', 'onomatopoetikum', 'artikel', 'pronomen', 'demonstrativpronomen', 'indefinitpronomen', 'interrogativpronomen', 'personalpronomen', 'possessivpronomen', 'reflexivpronomen', 'relativpronomen', 'reziprokpronomen', 'numerale', 'wiederholungszahlwort', 'zahlklassifikator', 'partikel', 'abtoenungspartikel', 'antwortpartikel', 'fokuspartikel', 'gradpartikel', 'modalpartikel', 'negationspartikel', 'vergleichspartikel');
  CREATE TYPE "public"."enum__words_v_version_detailed_word_types" AS ENUM('substantiv', 'verb', 'hilfsverb', 'adjektiv', 'adverb', 'interrogativadverb', 'konjunktionaladverb', 'lokaladverb', 'modaladverb', 'pronominaladverb', 'temporaladverb', 'praeposition', 'postposition', 'kontraktion', 'konjunktion', 'subjunktion', 'interjektion', 'grussformel', 'onomatopoetikum', 'artikel', 'pronomen', 'demonstrativpronomen', 'indefinitpronomen', 'interrogativpronomen', 'personalpronomen', 'possessivpronomen', 'reflexivpronomen', 'relativpronomen', 'reziprokpronomen', 'numerale', 'wiederholungszahlwort', 'zahlklassifikator', 'partikel', 'abtoenungspartikel', 'antwortpartikel', 'fokuspartikel', 'gradpartikel', 'modalpartikel', 'negationspartikel', 'vergleichspartikel');
  CREATE TABLE "words_detailed_word_types" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_words_detailed_word_types",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_words_v_version_detailed_word_types" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__words_v_version_detailed_word_types",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  ALTER TABLE "words_detailed_word_types" ADD CONSTRAINT "words_detailed_word_types_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_detailed_word_types" ADD CONSTRAINT "_words_v_version_detailed_word_types_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "words_detailed_word_types_order_idx" ON "words_detailed_word_types" USING btree ("order");
  CREATE INDEX "words_detailed_word_types_parent_idx" ON "words_detailed_word_types" USING btree ("parent_id");
  CREATE INDEX "_words_v_version_detailed_word_types_order_idx" ON "_words_v_version_detailed_word_types" USING btree ("order");
  CREATE INDEX "_words_v_version_detailed_word_types_parent_idx" ON "_words_v_version_detailed_word_types" USING btree ("parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   UPDATE "words" SET "import_fingerprint" = NULL, "import_fingerprint_fields" = NULL WHERE "import_fingerprint_fields" @> '["detailedWordTypes"]'::jsonb OR "id" IN (SELECT "parent_id" FROM "words_rels" WHERE "path" LIKE 'meanings.%.topicTags');
  UPDATE "_words_v" SET "version_import_fingerprint" = NULL, "version_import_fingerprint_fields" = NULL WHERE "version_import_fingerprint_fields" @> '["detailedWordTypes"]'::jsonb OR "id" IN (SELECT "parent_id" FROM "_words_v_rels" WHERE "path" LIKE 'version.meanings.%.topicTags');
  DELETE FROM "words_rels" WHERE "path" LIKE 'meanings.%.topicTags';
  DELETE FROM "_words_v_rels" WHERE "path" LIKE 'version.meanings.%.topicTags';
  DROP TABLE "words_detailed_word_types" CASCADE;
  DROP TABLE "_words_v_version_detailed_word_types" CASCADE;
  DROP TYPE "public"."enum_words_detailed_word_types";
  DROP TYPE "public"."enum__words_v_version_detailed_word_types";`)
}
