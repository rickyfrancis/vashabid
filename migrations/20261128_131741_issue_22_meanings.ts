import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_words_meanings_usage_labels" AS ENUM('vulgar', 'offensive', 'derogatory', 'impolite', 'slang', 'colloquial', 'euphemistic', 'humorous', 'formal', 'literary', 'outdated', 'archaic', 'historical', 'rare', 'figurative', 'austrian', 'swiss', 'regional', 'regional-gdr');
  CREATE TYPE "public"."enum_words_synonyms_usage_labels" AS ENUM('vulgar', 'offensive', 'derogatory', 'impolite', 'slang', 'colloquial', 'euphemistic', 'humorous', 'formal', 'literary', 'outdated', 'archaic', 'historical', 'rare', 'figurative', 'austrian', 'swiss', 'regional', 'regional-gdr');
  CREATE TYPE "public"."enum_words_synonyms_kind" AS ENUM('synonym', 'antonym');
  CREATE TYPE "public"."enum_words_top_synonyms_usage_labels" AS ENUM('vulgar', 'offensive', 'derogatory', 'impolite', 'slang', 'colloquial', 'euphemistic', 'humorous', 'formal', 'literary', 'outdated', 'archaic', 'historical', 'rare', 'figurative', 'austrian', 'swiss', 'regional', 'regional-gdr');
  CREATE TYPE "public"."enum_words_top_synonyms_kind" AS ENUM('synonym', 'antonym');
  CREATE TYPE "public"."enum__words_v_version_meanings_usage_labels" AS ENUM('vulgar', 'offensive', 'derogatory', 'impolite', 'slang', 'colloquial', 'euphemistic', 'humorous', 'formal', 'literary', 'outdated', 'archaic', 'historical', 'rare', 'figurative', 'austrian', 'swiss', 'regional', 'regional-gdr');
  CREATE TYPE "public"."enum__words_v_version_synonyms_usage_labels" AS ENUM('vulgar', 'offensive', 'derogatory', 'impolite', 'slang', 'colloquial', 'euphemistic', 'humorous', 'formal', 'literary', 'outdated', 'archaic', 'historical', 'rare', 'figurative', 'austrian', 'swiss', 'regional', 'regional-gdr');
  CREATE TYPE "public"."enum__words_v_version_synonyms_kind" AS ENUM('synonym', 'antonym');
  CREATE TYPE "public"."enum__words_v_version_top_synonyms_usage_labels" AS ENUM('vulgar', 'offensive', 'derogatory', 'impolite', 'slang', 'colloquial', 'euphemistic', 'humorous', 'formal', 'literary', 'outdated', 'archaic', 'historical', 'rare', 'figurative', 'austrian', 'swiss', 'regional', 'regional-gdr');
  CREATE TYPE "public"."enum__words_v_version_top_synonyms_kind" AS ENUM('synonym', 'antonym');
  CREATE TABLE "words_meanings_english_terms" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"term" varchar
  );
  
  CREATE TABLE "words_meanings_usage_labels" (
  	"order" integer NOT NULL,
  	"parent_id" varchar NOT NULL,
  	"value" "enum_words_meanings_usage_labels",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "words_meanings" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"meaning_id" varchar,
  	"homograph" numeric,
  	"qualifier" varchar,
  	"definition_german" varchar,
  	"english_gloss" varchar
  );
  
  CREATE TABLE "words_synonyms_usage_labels" (
  	"order" integer NOT NULL,
  	"parent_id" varchar NOT NULL,
  	"value" "enum_words_synonyms_usage_labels",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "words_synonyms" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"kind" "enum_words_synonyms_kind" DEFAULT 'synonym',
  	"term" varchar,
  	"meaning_id" varchar,
  	"flagged" boolean DEFAULT false,
  	"linked_word" varchar
  );
  
  CREATE TABLE "words_top_synonyms_usage_labels" (
  	"order" integer NOT NULL,
  	"parent_id" varchar NOT NULL,
  	"value" "enum_words_top_synonyms_usage_labels",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "words_top_synonyms" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"kind" "enum_words_top_synonyms_kind" DEFAULT 'synonym',
  	"term" varchar,
  	"linked_word" varchar
  );
  
  CREATE TABLE "_words_v_version_meanings_english_terms" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"term" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_words_v_version_meanings_usage_labels" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__words_v_version_meanings_usage_labels",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_words_v_version_meanings" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"meaning_id" varchar,
  	"homograph" numeric,
  	"qualifier" varchar,
  	"definition_german" varchar,
  	"english_gloss" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_words_v_version_synonyms_usage_labels" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__words_v_version_synonyms_usage_labels",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_words_v_version_synonyms" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"kind" "enum__words_v_version_synonyms_kind" DEFAULT 'synonym',
  	"term" varchar,
  	"meaning_id" varchar,
  	"flagged" boolean DEFAULT false,
  	"linked_word" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_words_v_version_top_synonyms_usage_labels" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__words_v_version_top_synonyms_usage_labels",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_words_v_version_top_synonyms" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"kind" "enum__words_v_version_top_synonyms_kind" DEFAULT 'synonym',
  	"term" varchar,
  	"linked_word" varchar,
  	"_uuid" varchar
  );
  
  ALTER TABLE "words_meanings_english_terms" ADD CONSTRAINT "words_meanings_english_terms_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words_meanings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_meanings_usage_labels" ADD CONSTRAINT "words_meanings_usage_labels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."words_meanings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_meanings" ADD CONSTRAINT "words_meanings_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_synonyms_usage_labels" ADD CONSTRAINT "words_synonyms_usage_labels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."words_synonyms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_synonyms" ADD CONSTRAINT "words_synonyms_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_top_synonyms_usage_labels" ADD CONSTRAINT "words_top_synonyms_usage_labels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."words_top_synonyms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_top_synonyms" ADD CONSTRAINT "words_top_synonyms_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_meanings_english_terms" ADD CONSTRAINT "_words_v_version_meanings_english_terms_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v_version_meanings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_meanings_usage_labels" ADD CONSTRAINT "_words_v_version_meanings_usage_labels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_words_v_version_meanings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_meanings" ADD CONSTRAINT "_words_v_version_meanings_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_synonyms_usage_labels" ADD CONSTRAINT "_words_v_version_synonyms_usage_labels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_words_v_version_synonyms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_synonyms" ADD CONSTRAINT "_words_v_version_synonyms_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_top_synonyms_usage_labels" ADD CONSTRAINT "_words_v_version_top_synonyms_usage_labels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_words_v_version_top_synonyms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_top_synonyms" ADD CONSTRAINT "_words_v_version_top_synonyms_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "words_meanings_english_terms_order_idx" ON "words_meanings_english_terms" USING btree ("_order");
  CREATE INDEX "words_meanings_english_terms_parent_id_idx" ON "words_meanings_english_terms" USING btree ("_parent_id");
  CREATE INDEX "words_meanings_usage_labels_order_idx" ON "words_meanings_usage_labels" USING btree ("order");
  CREATE INDEX "words_meanings_usage_labels_parent_idx" ON "words_meanings_usage_labels" USING btree ("parent_id");
  CREATE INDEX "words_meanings_order_idx" ON "words_meanings" USING btree ("_order");
  CREATE INDEX "words_meanings_parent_id_idx" ON "words_meanings" USING btree ("_parent_id");
  CREATE INDEX "words_meanings_meaning_id_idx" ON "words_meanings" USING btree ("meaning_id");
  CREATE INDEX "words_synonyms_usage_labels_order_idx" ON "words_synonyms_usage_labels" USING btree ("order");
  CREATE INDEX "words_synonyms_usage_labels_parent_idx" ON "words_synonyms_usage_labels" USING btree ("parent_id");
  CREATE INDEX "words_synonyms_order_idx" ON "words_synonyms" USING btree ("_order");
  CREATE INDEX "words_synonyms_parent_id_idx" ON "words_synonyms" USING btree ("_parent_id");
  CREATE INDEX "words_synonyms_meaning_id_idx" ON "words_synonyms" USING btree ("meaning_id");
  CREATE INDEX "words_top_synonyms_usage_labels_order_idx" ON "words_top_synonyms_usage_labels" USING btree ("order");
  CREATE INDEX "words_top_synonyms_usage_labels_parent_idx" ON "words_top_synonyms_usage_labels" USING btree ("parent_id");
  CREATE INDEX "words_top_synonyms_order_idx" ON "words_top_synonyms" USING btree ("_order");
  CREATE INDEX "words_top_synonyms_parent_id_idx" ON "words_top_synonyms" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_meanings_english_terms_order_idx" ON "_words_v_version_meanings_english_terms" USING btree ("_order");
  CREATE INDEX "_words_v_version_meanings_english_terms_parent_id_idx" ON "_words_v_version_meanings_english_terms" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_meanings_usage_labels_order_idx" ON "_words_v_version_meanings_usage_labels" USING btree ("order");
  CREATE INDEX "_words_v_version_meanings_usage_labels_parent_idx" ON "_words_v_version_meanings_usage_labels" USING btree ("parent_id");
  CREATE INDEX "_words_v_version_meanings_order_idx" ON "_words_v_version_meanings" USING btree ("_order");
  CREATE INDEX "_words_v_version_meanings_parent_id_idx" ON "_words_v_version_meanings" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_meanings_meaning_id_idx" ON "_words_v_version_meanings" USING btree ("meaning_id");
  CREATE INDEX "_words_v_version_synonyms_usage_labels_order_idx" ON "_words_v_version_synonyms_usage_labels" USING btree ("order");
  CREATE INDEX "_words_v_version_synonyms_usage_labels_parent_idx" ON "_words_v_version_synonyms_usage_labels" USING btree ("parent_id");
  CREATE INDEX "_words_v_version_synonyms_order_idx" ON "_words_v_version_synonyms" USING btree ("_order");
  CREATE INDEX "_words_v_version_synonyms_parent_id_idx" ON "_words_v_version_synonyms" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_synonyms_meaning_id_idx" ON "_words_v_version_synonyms" USING btree ("meaning_id");
  CREATE INDEX "_words_v_version_top_synonyms_usage_labels_order_idx" ON "_words_v_version_top_synonyms_usage_labels" USING btree ("order");
  CREATE INDEX "_words_v_version_top_synonyms_usage_labels_parent_idx" ON "_words_v_version_top_synonyms_usage_labels" USING btree ("parent_id");
  CREATE INDEX "_words_v_version_top_synonyms_order_idx" ON "_words_v_version_top_synonyms" USING btree ("_order");
  CREATE INDEX "_words_v_version_top_synonyms_parent_id_idx" ON "_words_v_version_top_synonyms" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "words_meanings_english_terms" CASCADE;
  DROP TABLE "words_meanings_usage_labels" CASCADE;
  DROP TABLE "words_meanings" CASCADE;
  DROP TABLE "words_synonyms_usage_labels" CASCADE;
  DROP TABLE "words_synonyms" CASCADE;
  DROP TABLE "words_top_synonyms_usage_labels" CASCADE;
  DROP TABLE "words_top_synonyms" CASCADE;
  DROP TABLE "_words_v_version_meanings_english_terms" CASCADE;
  DROP TABLE "_words_v_version_meanings_usage_labels" CASCADE;
  DROP TABLE "_words_v_version_meanings" CASCADE;
  DROP TABLE "_words_v_version_synonyms_usage_labels" CASCADE;
  DROP TABLE "_words_v_version_synonyms" CASCADE;
  DROP TABLE "_words_v_version_top_synonyms_usage_labels" CASCADE;
  DROP TABLE "_words_v_version_top_synonyms" CASCADE;
  DROP TYPE "public"."enum_words_meanings_usage_labels";
  DROP TYPE "public"."enum_words_synonyms_usage_labels";
  DROP TYPE "public"."enum_words_synonyms_kind";
  DROP TYPE "public"."enum_words_top_synonyms_usage_labels";
  DROP TYPE "public"."enum_words_top_synonyms_kind";
  DROP TYPE "public"."enum__words_v_version_meanings_usage_labels";
  DROP TYPE "public"."enum__words_v_version_synonyms_usage_labels";
  DROP TYPE "public"."enum__words_v_version_synonyms_kind";
  DROP TYPE "public"."enum__words_v_version_top_synonyms_usage_labels";
  DROP TYPE "public"."enum__words_v_version_top_synonyms_kind";`)
}
