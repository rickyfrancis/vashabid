import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_words_noun_all_articles" AS ENUM('der', 'die', 'das');
  CREATE TYPE "public"."enum_words_noun_cases_grammatical_case" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum_words_noun_cases_number" AS ENUM('singular', 'plural');
  CREATE TYPE "public"."enum_words_adjective_declension_declension" AS ENUM('strong', 'weak', 'mixed');
  CREATE TYPE "public"."enum_words_adjective_declension_grammatical_case" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum_words_adjective_declension_gender" AS ENUM('masculine', 'feminine', 'neuter', 'plural');
  CREATE TYPE "public"."enum_words_preposition_governed_cases" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum_words_noun_article" AS ENUM('der', 'die', 'das');
  CREATE TYPE "public"."enum__words_v_version_noun_all_articles" AS ENUM('der', 'die', 'das');
  CREATE TYPE "public"."enum__words_v_version_noun_cases_grammatical_case" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum__words_v_version_noun_cases_number" AS ENUM('singular', 'plural');
  CREATE TYPE "public"."enum__words_v_version_adjective_declension_declension" AS ENUM('strong', 'weak', 'mixed');
  CREATE TYPE "public"."enum__words_v_version_adjective_declension_grammatical_case" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum__words_v_version_adjective_declension_gender" AS ENUM('masculine', 'feminine', 'neuter', 'plural');
  CREATE TYPE "public"."enum__words_v_version_preposition_governed_cases" AS ENUM('nominative', 'accusative', 'dative', 'genitive');
  CREATE TYPE "public"."enum__words_v_version_noun_article" AS ENUM('der', 'die', 'das');
  CREATE TYPE "public"."enum_gender_rules_article" AS ENUM('der', 'die', 'das');
  CREATE TYPE "public"."enum_gender_rules_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_gender_rules_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__gender_rules_v_version_article" AS ENUM('der', 'die', 'das');
  CREATE TYPE "public"."enum__gender_rules_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__gender_rules_v_version_status" AS ENUM('draft', 'published');
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'gender-rules' BEFORE 'words';
  ALTER TYPE "public"."enum_import_runs_conflicts_collection" ADD VALUE 'gender-rules' BEFORE 'words';
  ALTER TYPE "public"."enum_import_runs_archived_collection" ADD VALUE 'gender-rules' BEFORE 'words';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'gender-rules' BEFORE 'words';
  CREATE TABLE "words_noun_all_articles" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_words_noun_all_articles",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "words_noun_cases" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"grammatical_case" "enum_words_noun_cases_grammatical_case",
  	"number" "enum_words_noun_cases_number",
  	"form" varchar
  );
  
  CREATE TABLE "words_adjective_declension" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"declension" "enum_words_adjective_declension_declension",
  	"grammatical_case" "enum_words_adjective_declension_grammatical_case",
  	"gender" "enum_words_adjective_declension_gender",
  	"form" varchar
  );
  
  CREATE TABLE "words_preposition_governed_cases" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_words_preposition_governed_cases",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_words_v_version_noun_all_articles" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__words_v_version_noun_all_articles",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_words_v_version_noun_cases" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"grammatical_case" "enum__words_v_version_noun_cases_grammatical_case",
  	"number" "enum__words_v_version_noun_cases_number",
  	"form" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_words_v_version_adjective_declension" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"declension" "enum__words_v_version_adjective_declension_declension",
  	"grammatical_case" "enum__words_v_version_adjective_declension_grammatical_case",
  	"gender" "enum__words_v_version_adjective_declension_gender",
  	"form" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_words_v_version_preposition_governed_cases" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__words_v_version_preposition_governed_cases",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "gender_rules" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"ending" varchar,
  	"article" "enum_gender_rules_article",
  	"examples" varchar,
  	"exceptions_example" varchar,
  	"note" varchar,
  	"listed_on_wikipedia" boolean DEFAULT false,
  	"reliability" numeric,
  	"nouns" numeric,
  	"type_reliability" numeric,
  	"families" numeric,
  	"family_exceptions" numeric,
  	"list_words" numeric,
  	"list_word_exceptions" numeric,
  	"lifecycle_status" "enum_gender_rules_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_gender_rules_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_gender_rules_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_ending" varchar,
  	"version_article" "enum__gender_rules_v_version_article",
  	"version_examples" varchar,
  	"version_exceptions_example" varchar,
  	"version_note" varchar,
  	"version_listed_on_wikipedia" boolean DEFAULT false,
  	"version_reliability" numeric,
  	"version_nouns" numeric,
  	"version_type_reliability" numeric,
  	"version_families" numeric,
  	"version_family_exceptions" numeric,
  	"version_list_words" numeric,
  	"version_list_word_exceptions" numeric,
  	"version_lifecycle_status" "enum__gender_rules_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__gender_rules_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  ALTER TABLE "words" ADD COLUMN "noun_article" "enum_words_noun_article";
  ALTER TABLE "words" ADD COLUMN "noun_genitive" varchar;
  ALTER TABLE "words" ADD COLUMN "noun_plural_only" boolean;
  ALTER TABLE "words" ADD COLUMN "noun_singular_only" boolean;
  ALTER TABLE "words" ADD COLUMN "noun_gender_rule_id" integer;
  ALTER TABLE "words" ADD COLUMN "noun_gender_exception" boolean;
  ALTER TABLE "words" ADD COLUMN "noun_plural_pattern" varchar;
  ALTER TABLE "words" ADD COLUMN "noun_plural_issue" varchar;
  ALTER TABLE "words" ADD COLUMN "adjective_comparative" varchar;
  ALTER TABLE "words" ADD COLUMN "adjective_superlative" varchar;
  ALTER TABLE "words" ADD COLUMN "preposition_contraction_of" varchar;
  ALTER TABLE "words" ADD COLUMN "preposition_case_note" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_noun_article" "enum__words_v_version_noun_article";
  ALTER TABLE "_words_v" ADD COLUMN "version_noun_genitive" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_noun_plural_only" boolean;
  ALTER TABLE "_words_v" ADD COLUMN "version_noun_singular_only" boolean;
  ALTER TABLE "_words_v" ADD COLUMN "version_noun_gender_rule_id" integer;
  ALTER TABLE "_words_v" ADD COLUMN "version_noun_gender_exception" boolean;
  ALTER TABLE "_words_v" ADD COLUMN "version_noun_plural_pattern" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_noun_plural_issue" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_adjective_comparative" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_adjective_superlative" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_preposition_contraction_of" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_preposition_case_note" varchar;
  ALTER TABLE "import_runs_rels" ADD COLUMN "gender_rules_id" integer;
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "gender_rules_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "gender_rules_id" integer;
  ALTER TABLE "words_noun_all_articles" ADD CONSTRAINT "words_noun_all_articles_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_noun_cases" ADD CONSTRAINT "words_noun_cases_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_adjective_declension" ADD CONSTRAINT "words_adjective_declension_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_preposition_governed_cases" ADD CONSTRAINT "words_preposition_governed_cases_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_noun_all_articles" ADD CONSTRAINT "_words_v_version_noun_all_articles_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_noun_cases" ADD CONSTRAINT "_words_v_version_noun_cases_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_adjective_declension" ADD CONSTRAINT "_words_v_version_adjective_declension_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_preposition_governed_cases" ADD CONSTRAINT "_words_v_version_preposition_governed_cases_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_gender_rules_v" ADD CONSTRAINT "_gender_rules_v_parent_id_gender_rules_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."gender_rules"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "words_noun_all_articles_order_idx" ON "words_noun_all_articles" USING btree ("order");
  CREATE INDEX "words_noun_all_articles_parent_idx" ON "words_noun_all_articles" USING btree ("parent_id");
  CREATE INDEX "words_noun_cases_order_idx" ON "words_noun_cases" USING btree ("_order");
  CREATE INDEX "words_noun_cases_parent_id_idx" ON "words_noun_cases" USING btree ("_parent_id");
  CREATE INDEX "words_noun_cases_form_idx" ON "words_noun_cases" USING btree ("form");
  CREATE INDEX "words_adjective_declension_order_idx" ON "words_adjective_declension" USING btree ("_order");
  CREATE INDEX "words_adjective_declension_parent_id_idx" ON "words_adjective_declension" USING btree ("_parent_id");
  CREATE INDEX "words_adjective_declension_form_idx" ON "words_adjective_declension" USING btree ("form");
  CREATE INDEX "words_preposition_governed_cases_order_idx" ON "words_preposition_governed_cases" USING btree ("order");
  CREATE INDEX "words_preposition_governed_cases_parent_idx" ON "words_preposition_governed_cases" USING btree ("parent_id");
  CREATE INDEX "_words_v_version_noun_all_articles_order_idx" ON "_words_v_version_noun_all_articles" USING btree ("order");
  CREATE INDEX "_words_v_version_noun_all_articles_parent_idx" ON "_words_v_version_noun_all_articles" USING btree ("parent_id");
  CREATE INDEX "_words_v_version_noun_cases_order_idx" ON "_words_v_version_noun_cases" USING btree ("_order");
  CREATE INDEX "_words_v_version_noun_cases_parent_id_idx" ON "_words_v_version_noun_cases" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_noun_cases_form_idx" ON "_words_v_version_noun_cases" USING btree ("form");
  CREATE INDEX "_words_v_version_adjective_declension_order_idx" ON "_words_v_version_adjective_declension" USING btree ("_order");
  CREATE INDEX "_words_v_version_adjective_declension_parent_id_idx" ON "_words_v_version_adjective_declension" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_adjective_declension_form_idx" ON "_words_v_version_adjective_declension" USING btree ("form");
  CREATE INDEX "_words_v_version_preposition_governed_cases_order_idx" ON "_words_v_version_preposition_governed_cases" USING btree ("order");
  CREATE INDEX "_words_v_version_preposition_governed_cases_parent_idx" ON "_words_v_version_preposition_governed_cases" USING btree ("parent_id");
  CREATE INDEX "gender_rules_ending_idx" ON "gender_rules" USING btree ("ending");
  CREATE INDEX "gender_rules_lifecycle_status_idx" ON "gender_rules" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "gender_rules_import_key_idx" ON "gender_rules" USING btree ("import_key");
  CREATE INDEX "gender_rules_edited_idx" ON "gender_rules" USING btree ("edited");
  CREATE INDEX "gender_rules_open_import_conflict_idx" ON "gender_rules" USING btree ("open_import_conflict");
  CREATE INDEX "gender_rules_updated_at_idx" ON "gender_rules" USING btree ("updated_at");
  CREATE INDEX "gender_rules_created_at_idx" ON "gender_rules" USING btree ("created_at");
  CREATE INDEX "gender_rules__status_idx" ON "gender_rules" USING btree ("_status");
  CREATE INDEX "_gender_rules_v_parent_idx" ON "_gender_rules_v" USING btree ("parent_id");
  CREATE INDEX "_gender_rules_v_version_version_ending_idx" ON "_gender_rules_v" USING btree ("version_ending");
  CREATE INDEX "_gender_rules_v_version_version_lifecycle_status_idx" ON "_gender_rules_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_gender_rules_v_version_version_import_key_idx" ON "_gender_rules_v" USING btree ("version_import_key");
  CREATE INDEX "_gender_rules_v_version_version_edited_idx" ON "_gender_rules_v" USING btree ("version_edited");
  CREATE INDEX "_gender_rules_v_version_version_open_import_conflict_idx" ON "_gender_rules_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_gender_rules_v_version_version_updated_at_idx" ON "_gender_rules_v" USING btree ("version_updated_at");
  CREATE INDEX "_gender_rules_v_version_version_created_at_idx" ON "_gender_rules_v" USING btree ("version_created_at");
  CREATE INDEX "_gender_rules_v_version_version__status_idx" ON "_gender_rules_v" USING btree ("version__status");
  CREATE INDEX "_gender_rules_v_created_at_idx" ON "_gender_rules_v" USING btree ("created_at");
  CREATE INDEX "_gender_rules_v_updated_at_idx" ON "_gender_rules_v" USING btree ("updated_at");
  CREATE INDEX "_gender_rules_v_latest_idx" ON "_gender_rules_v" USING btree ("latest");
  ALTER TABLE "words" ADD CONSTRAINT "words_noun_gender_rule_id_gender_rules_id_fk" FOREIGN KEY ("noun_gender_rule_id") REFERENCES "public"."gender_rules"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_words_v" ADD CONSTRAINT "_words_v_version_noun_gender_rule_id_gender_rules_id_fk" FOREIGN KEY ("version_noun_gender_rule_id") REFERENCES "public"."gender_rules"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "import_runs_rels" ADD CONSTRAINT "import_runs_rels_gender_rules_fk" FOREIGN KEY ("gender_rules_id") REFERENCES "public"."gender_rules"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_gender_rules_fk" FOREIGN KEY ("gender_rules_id") REFERENCES "public"."gender_rules"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_gender_rules_fk" FOREIGN KEY ("gender_rules_id") REFERENCES "public"."gender_rules"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "words_noun_noun_gender_rule_idx" ON "words" USING btree ("noun_gender_rule_id");
  CREATE INDEX "_words_v_version_noun_version_noun_gender_rule_idx" ON "_words_v" USING btree ("version_noun_gender_rule_id");
  CREATE INDEX "import_runs_rels_gender_rules_id_idx" ON "import_runs_rels" USING btree ("gender_rules_id");
  CREATE INDEX "import_conflicts_rels_gender_rules_id_idx" ON "import_conflicts_rels" USING btree ("gender_rules_id");
  CREATE INDEX "payload_locked_documents_rels_gender_rules_id_idx" ON "payload_locked_documents_rels" USING btree ("gender_rules_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "words_noun_all_articles" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "words_noun_cases" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "words_adjective_declension" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "words_preposition_governed_cases" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_words_v_version_noun_all_articles" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_words_v_version_noun_cases" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_words_v_version_adjective_declension" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_words_v_version_preposition_governed_cases" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "gender_rules" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_gender_rules_v" DISABLE ROW LEVEL SECURITY;
  -- Before the tables: DROP TABLE … CASCADE would already have removed them.
  ALTER TABLE "words" DROP CONSTRAINT "words_noun_gender_rule_id_gender_rules_id_fk";
  ALTER TABLE "_words_v" DROP CONSTRAINT "_words_v_version_noun_gender_rule_id_gender_rules_id_fk";
  ALTER TABLE "import_runs_rels" DROP CONSTRAINT "import_runs_rels_gender_rules_fk";
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT "import_conflicts_rels_gender_rules_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_gender_rules_fk";
  DROP TABLE "words_noun_all_articles" CASCADE;
  DROP TABLE "words_noun_cases" CASCADE;
  DROP TABLE "words_adjective_declension" CASCADE;
  DROP TABLE "words_preposition_governed_cases" CASCADE;
  DROP TABLE "_words_v_version_noun_all_articles" CASCADE;
  DROP TABLE "_words_v_version_noun_cases" CASCADE;
  DROP TABLE "_words_v_version_adjective_declension" CASCADE;
  DROP TABLE "_words_v_version_preposition_governed_cases" CASCADE;
  DROP TABLE "gender_rules" CASCADE;
  DROP TABLE "_gender_rules_v" CASCADE;
  -- Rows naming the dropped collection can't take the old enum.
  DELETE FROM "import_runs_counts" WHERE "collection" = 'gender-rules';
  DELETE FROM "import_runs_conflicts" WHERE "collection" = 'gender-rules';
  DELETE FROM "import_runs_archived" WHERE "collection" = 'gender-rules';
  DELETE FROM "import_conflicts" WHERE "collection" = 'gender-rules';
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_counts_collection";
  CREATE TYPE "public"."enum_import_runs_counts_collection" AS ENUM('words', 'batches', 'cefr-milestones');
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_counts_collection" USING "collection"::"public"."enum_import_runs_counts_collection";
  ALTER TABLE "import_runs_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_conflicts_collection";
  CREATE TYPE "public"."enum_import_runs_conflicts_collection" AS ENUM('words', 'batches');
  ALTER TABLE "import_runs_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_conflicts_collection" USING "collection"::"public"."enum_import_runs_conflicts_collection";
  ALTER TABLE "import_runs_archived" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_archived_collection";
  CREATE TYPE "public"."enum_import_runs_archived_collection" AS ENUM('words', 'batches');
  ALTER TABLE "import_runs_archived" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_archived_collection" USING "collection"::"public"."enum_import_runs_archived_collection";
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('words', 'batches');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "words_noun_noun_gender_rule_idx";
  DROP INDEX "_words_v_version_noun_version_noun_gender_rule_idx";
  DROP INDEX "import_runs_rels_gender_rules_id_idx";
  DROP INDEX "import_conflicts_rels_gender_rules_id_idx";
  DROP INDEX "payload_locked_documents_rels_gender_rules_id_idx";
  ALTER TABLE "words" DROP COLUMN "noun_article";
  ALTER TABLE "words" DROP COLUMN "noun_genitive";
  ALTER TABLE "words" DROP COLUMN "noun_plural_only";
  ALTER TABLE "words" DROP COLUMN "noun_singular_only";
  ALTER TABLE "words" DROP COLUMN "noun_gender_rule_id";
  ALTER TABLE "words" DROP COLUMN "noun_gender_exception";
  ALTER TABLE "words" DROP COLUMN "noun_plural_pattern";
  ALTER TABLE "words" DROP COLUMN "noun_plural_issue";
  ALTER TABLE "words" DROP COLUMN "adjective_comparative";
  ALTER TABLE "words" DROP COLUMN "adjective_superlative";
  ALTER TABLE "words" DROP COLUMN "preposition_contraction_of";
  ALTER TABLE "words" DROP COLUMN "preposition_case_note";
  ALTER TABLE "_words_v" DROP COLUMN "version_noun_article";
  ALTER TABLE "_words_v" DROP COLUMN "version_noun_genitive";
  ALTER TABLE "_words_v" DROP COLUMN "version_noun_plural_only";
  ALTER TABLE "_words_v" DROP COLUMN "version_noun_singular_only";
  ALTER TABLE "_words_v" DROP COLUMN "version_noun_gender_rule_id";
  ALTER TABLE "_words_v" DROP COLUMN "version_noun_gender_exception";
  ALTER TABLE "_words_v" DROP COLUMN "version_noun_plural_pattern";
  ALTER TABLE "_words_v" DROP COLUMN "version_noun_plural_issue";
  ALTER TABLE "_words_v" DROP COLUMN "version_adjective_comparative";
  ALTER TABLE "_words_v" DROP COLUMN "version_adjective_superlative";
  ALTER TABLE "_words_v" DROP COLUMN "version_preposition_contraction_of";
  ALTER TABLE "_words_v" DROP COLUMN "version_preposition_case_note";
  ALTER TABLE "import_runs_rels" DROP COLUMN "gender_rules_id";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "gender_rules_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "gender_rules_id";
  DROP TYPE "public"."enum_words_noun_all_articles";
  DROP TYPE "public"."enum_words_noun_cases_grammatical_case";
  DROP TYPE "public"."enum_words_noun_cases_number";
  DROP TYPE "public"."enum_words_adjective_declension_declension";
  DROP TYPE "public"."enum_words_adjective_declension_grammatical_case";
  DROP TYPE "public"."enum_words_adjective_declension_gender";
  DROP TYPE "public"."enum_words_preposition_governed_cases";
  DROP TYPE "public"."enum_words_noun_article";
  DROP TYPE "public"."enum__words_v_version_noun_all_articles";
  DROP TYPE "public"."enum__words_v_version_noun_cases_grammatical_case";
  DROP TYPE "public"."enum__words_v_version_noun_cases_number";
  DROP TYPE "public"."enum__words_v_version_adjective_declension_declension";
  DROP TYPE "public"."enum__words_v_version_adjective_declension_grammatical_case";
  DROP TYPE "public"."enum__words_v_version_adjective_declension_gender";
  DROP TYPE "public"."enum__words_v_version_preposition_governed_cases";
  DROP TYPE "public"."enum__words_v_version_noun_article";
  DROP TYPE "public"."enum_gender_rules_article";
  DROP TYPE "public"."enum_gender_rules_lifecycle_status";
  DROP TYPE "public"."enum_gender_rules_status";
  DROP TYPE "public"."enum__gender_rules_v_version_article";
  DROP TYPE "public"."enum__gender_rules_v_version_lifecycle_status";
  DROP TYPE "public"."enum__gender_rules_v_version_status";`)
}
