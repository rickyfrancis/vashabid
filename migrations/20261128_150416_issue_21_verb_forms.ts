import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_words_verb_auxiliaries" AS ENUM('haben', 'sein');
  CREATE TYPE "public"."enum_words_verb_conjugation_tense" AS ENUM('present', 'preterite', 'perfect', 'pluperfect', 'future-1', 'future-2', 'subjunctive-1', 'subjunctive-2', 'subjunctive-2-wuerde', 'imperative');
  CREATE TYPE "public"."enum_words_verb_conjugation_person" AS ENUM('first-singular', 'second-singular', 'third-singular', 'first-plural', 'second-plural', 'third-plural', 'formal');
  CREATE TYPE "public"."enum_words_verb_object_cases" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum_words_verb_prepositions_grammatical_case" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum_words_verb_verb_type" AS ENUM('regular', 'strong', 'mixed');
  CREATE TYPE "public"."enum_words_verb_transitivity" AS ENUM('intransitive', 'reflexive', 'prepositional', 'clause', 'unknown');
  CREATE TYPE "public"."enum_words_verb_reflexive" AS ENUM('accusative', 'dative');
  CREATE TYPE "public"."enum_words_verb_reflexive_use" AS ENUM('only', 'often', 'also');
  CREATE TYPE "public"."enum__words_v_version_verb_auxiliaries" AS ENUM('haben', 'sein');
  CREATE TYPE "public"."enum__words_v_version_verb_conjugation_tense" AS ENUM('present', 'preterite', 'perfect', 'pluperfect', 'future-1', 'future-2', 'subjunctive-1', 'subjunctive-2', 'subjunctive-2-wuerde', 'imperative');
  CREATE TYPE "public"."enum__words_v_version_verb_conjugation_person" AS ENUM('first-singular', 'second-singular', 'third-singular', 'first-plural', 'second-plural', 'third-plural', 'formal');
  CREATE TYPE "public"."enum__words_v_version_verb_object_cases" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum__words_v_version_verb_prepositions_grammatical_case" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum__words_v_version_verb_verb_type" AS ENUM('regular', 'strong', 'mixed');
  CREATE TYPE "public"."enum__words_v_version_verb_transitivity" AS ENUM('intransitive', 'reflexive', 'prepositional', 'clause', 'unknown');
  CREATE TYPE "public"."enum__words_v_version_verb_reflexive" AS ENUM('accusative', 'dative');
  CREATE TYPE "public"."enum__words_v_version_verb_reflexive_use" AS ENUM('only', 'often', 'also');
  CREATE TABLE "words_verb_auxiliaries" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_words_verb_auxiliaries",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "words_verb_conjugation" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"tense" "enum_words_verb_conjugation_tense",
  	"person" "enum_words_verb_conjugation_person",
  	"form" varchar
  );
  
  CREATE TABLE "words_verb_object_cases" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_words_verb_object_cases",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "words_verb_meaning_patterns" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"pattern" varchar,
  	"english_meaning" varchar
  );
  
  CREATE TABLE "words_verb_prepositions" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"preposition" varchar,
  	"grammatical_case" "enum_words_verb_prepositions_grammatical_case"
  );
  
  CREATE TABLE "_words_v_version_verb_auxiliaries" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__words_v_version_verb_auxiliaries",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_words_v_version_verb_conjugation" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"tense" "enum__words_v_version_verb_conjugation_tense",
  	"person" "enum__words_v_version_verb_conjugation_person",
  	"form" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_words_v_version_verb_object_cases" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__words_v_version_verb_object_cases",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_words_v_version_verb_meaning_patterns" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"pattern" varchar,
  	"english_meaning" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_words_v_version_verb_prepositions" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"preposition" varchar,
  	"grammatical_case" "enum__words_v_version_verb_prepositions_grammatical_case",
  	"_uuid" varchar
  );
  
  ALTER TABLE "words" ADD COLUMN "verb_present3sg" varchar;
  ALTER TABLE "words" ADD COLUMN "verb_praeteritum" varchar;
  ALTER TABLE "words" ADD COLUMN "verb_partizip2" varchar;
  ALTER TABLE "words" ADD COLUMN "verb_auxiliary_note" varchar;
  ALTER TABLE "words" ADD COLUMN "verb_verb_type" "enum_words_verb_verb_type";
  ALTER TABLE "words" ADD COLUMN "verb_ablaut" varchar;
  ALTER TABLE "words" ADD COLUMN "verb_strong_class" numeric;
  ALTER TABLE "words" ADD COLUMN "verb_irregular" boolean;
  ALTER TABLE "words" ADD COLUMN "verb_present_change" varchar;
  ALTER TABLE "words" ADD COLUMN "verb_separable" boolean;
  ALTER TABLE "words" ADD COLUMN "verb_separable_prefix" varchar;
  ALTER TABLE "words" ADD COLUMN "verb_transitivity" "enum_words_verb_transitivity";
  ALTER TABLE "words" ADD COLUMN "verb_reflexive" "enum_words_verb_reflexive";
  ALTER TABLE "words" ADD COLUMN "verb_reflexive_use" "enum_words_verb_reflexive_use";
  ALTER TABLE "words" ADD COLUMN "verb_reflexive_share" numeric;
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_present3sg" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_praeteritum" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_partizip2" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_auxiliary_note" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_verb_type" "enum__words_v_version_verb_verb_type";
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_ablaut" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_strong_class" numeric;
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_irregular" boolean;
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_present_change" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_separable" boolean;
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_separable_prefix" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_transitivity" "enum__words_v_version_verb_transitivity";
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_reflexive" "enum__words_v_version_verb_reflexive";
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_reflexive_use" "enum__words_v_version_verb_reflexive_use";
  ALTER TABLE "_words_v" ADD COLUMN "version_verb_reflexive_share" numeric;
  ALTER TABLE "words_verb_auxiliaries" ADD CONSTRAINT "words_verb_auxiliaries_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_verb_conjugation" ADD CONSTRAINT "words_verb_conjugation_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_verb_object_cases" ADD CONSTRAINT "words_verb_object_cases_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_verb_meaning_patterns" ADD CONSTRAINT "words_verb_meaning_patterns_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_verb_prepositions" ADD CONSTRAINT "words_verb_prepositions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_verb_auxiliaries" ADD CONSTRAINT "_words_v_version_verb_auxiliaries_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_verb_conjugation" ADD CONSTRAINT "_words_v_version_verb_conjugation_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_verb_object_cases" ADD CONSTRAINT "_words_v_version_verb_object_cases_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_verb_meaning_patterns" ADD CONSTRAINT "_words_v_version_verb_meaning_patterns_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_verb_prepositions" ADD CONSTRAINT "_words_v_version_verb_prepositions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "words_verb_auxiliaries_order_idx" ON "words_verb_auxiliaries" USING btree ("order");
  CREATE INDEX "words_verb_auxiliaries_parent_idx" ON "words_verb_auxiliaries" USING btree ("parent_id");
  CREATE INDEX "words_verb_conjugation_order_idx" ON "words_verb_conjugation" USING btree ("_order");
  CREATE INDEX "words_verb_conjugation_parent_id_idx" ON "words_verb_conjugation" USING btree ("_parent_id");
  CREATE INDEX "words_verb_conjugation_form_idx" ON "words_verb_conjugation" USING btree ("form");
  CREATE INDEX "words_verb_object_cases_order_idx" ON "words_verb_object_cases" USING btree ("order");
  CREATE INDEX "words_verb_object_cases_parent_idx" ON "words_verb_object_cases" USING btree ("parent_id");
  CREATE INDEX "words_verb_meaning_patterns_order_idx" ON "words_verb_meaning_patterns" USING btree ("_order");
  CREATE INDEX "words_verb_meaning_patterns_parent_id_idx" ON "words_verb_meaning_patterns" USING btree ("_parent_id");
  CREATE INDEX "words_verb_prepositions_order_idx" ON "words_verb_prepositions" USING btree ("_order");
  CREATE INDEX "words_verb_prepositions_parent_id_idx" ON "words_verb_prepositions" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_verb_auxiliaries_order_idx" ON "_words_v_version_verb_auxiliaries" USING btree ("order");
  CREATE INDEX "_words_v_version_verb_auxiliaries_parent_idx" ON "_words_v_version_verb_auxiliaries" USING btree ("parent_id");
  CREATE INDEX "_words_v_version_verb_conjugation_order_idx" ON "_words_v_version_verb_conjugation" USING btree ("_order");
  CREATE INDEX "_words_v_version_verb_conjugation_parent_id_idx" ON "_words_v_version_verb_conjugation" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_verb_conjugation_form_idx" ON "_words_v_version_verb_conjugation" USING btree ("form");
  CREATE INDEX "_words_v_version_verb_object_cases_order_idx" ON "_words_v_version_verb_object_cases" USING btree ("order");
  CREATE INDEX "_words_v_version_verb_object_cases_parent_idx" ON "_words_v_version_verb_object_cases" USING btree ("parent_id");
  CREATE INDEX "_words_v_version_verb_meaning_patterns_order_idx" ON "_words_v_version_verb_meaning_patterns" USING btree ("_order");
  CREATE INDEX "_words_v_version_verb_meaning_patterns_parent_id_idx" ON "_words_v_version_verb_meaning_patterns" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_verb_prepositions_order_idx" ON "_words_v_version_verb_prepositions" USING btree ("_order");
  CREATE INDEX "_words_v_version_verb_prepositions_parent_id_idx" ON "_words_v_version_verb_prepositions" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "words_verb_auxiliaries" CASCADE;
  DROP TABLE "words_verb_conjugation" CASCADE;
  DROP TABLE "words_verb_object_cases" CASCADE;
  DROP TABLE "words_verb_meaning_patterns" CASCADE;
  DROP TABLE "words_verb_prepositions" CASCADE;
  DROP TABLE "_words_v_version_verb_auxiliaries" CASCADE;
  DROP TABLE "_words_v_version_verb_conjugation" CASCADE;
  DROP TABLE "_words_v_version_verb_object_cases" CASCADE;
  DROP TABLE "_words_v_version_verb_meaning_patterns" CASCADE;
  DROP TABLE "_words_v_version_verb_prepositions" CASCADE;
  ALTER TABLE "words" DROP COLUMN "verb_present3sg";
  ALTER TABLE "words" DROP COLUMN "verb_praeteritum";
  ALTER TABLE "words" DROP COLUMN "verb_partizip2";
  ALTER TABLE "words" DROP COLUMN "verb_auxiliary_note";
  ALTER TABLE "words" DROP COLUMN "verb_verb_type";
  ALTER TABLE "words" DROP COLUMN "verb_ablaut";
  ALTER TABLE "words" DROP COLUMN "verb_strong_class";
  ALTER TABLE "words" DROP COLUMN "verb_irregular";
  ALTER TABLE "words" DROP COLUMN "verb_present_change";
  ALTER TABLE "words" DROP COLUMN "verb_separable";
  ALTER TABLE "words" DROP COLUMN "verb_separable_prefix";
  ALTER TABLE "words" DROP COLUMN "verb_transitivity";
  ALTER TABLE "words" DROP COLUMN "verb_reflexive";
  ALTER TABLE "words" DROP COLUMN "verb_reflexive_use";
  ALTER TABLE "words" DROP COLUMN "verb_reflexive_share";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_present3sg";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_praeteritum";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_partizip2";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_auxiliary_note";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_verb_type";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_ablaut";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_strong_class";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_irregular";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_present_change";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_separable";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_separable_prefix";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_transitivity";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_reflexive";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_reflexive_use";
  ALTER TABLE "_words_v" DROP COLUMN "version_verb_reflexive_share";
  DROP TYPE "public"."enum_words_verb_auxiliaries";
  DROP TYPE "public"."enum_words_verb_conjugation_tense";
  DROP TYPE "public"."enum_words_verb_conjugation_person";
  DROP TYPE "public"."enum_words_verb_object_cases";
  DROP TYPE "public"."enum_words_verb_prepositions_grammatical_case";
  DROP TYPE "public"."enum_words_verb_verb_type";
  DROP TYPE "public"."enum_words_verb_transitivity";
  DROP TYPE "public"."enum_words_verb_reflexive";
  DROP TYPE "public"."enum_words_verb_reflexive_use";
  DROP TYPE "public"."enum__words_v_version_verb_auxiliaries";
  DROP TYPE "public"."enum__words_v_version_verb_conjugation_tense";
  DROP TYPE "public"."enum__words_v_version_verb_conjugation_person";
  DROP TYPE "public"."enum__words_v_version_verb_object_cases";
  DROP TYPE "public"."enum__words_v_version_verb_prepositions_grammatical_case";
  DROP TYPE "public"."enum__words_v_version_verb_verb_type";
  DROP TYPE "public"."enum__words_v_version_verb_transitivity";
  DROP TYPE "public"."enum__words_v_version_verb_reflexive";
  DROP TYPE "public"."enum__words_v_version_verb_reflexive_use";`)
}
