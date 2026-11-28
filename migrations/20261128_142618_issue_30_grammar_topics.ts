import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_grammar_topics_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__grammar_topics_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_import_runs_warnings_kind" AS ENUM('explanation', 'scenario-link');
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'grammar-topics' BEFORE 'cefr-milestones';
  ALTER TYPE "public"."enum_import_runs_conflicts_collection" ADD VALUE 'grammar-topics';
  ALTER TYPE "public"."enum_import_runs_archived_collection" ADD VALUE 'grammar-topics';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'grammar-topics';
  CREATE TABLE "grammar_topics_links" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"url" varchar
  );
  
  CREATE TABLE "grammar_topics_english_explanations" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"explanation" jsonb
  );
  
  CREATE TABLE "_grammar_topics_v_version_links" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"url" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_grammar_topics_v_version_english_explanations" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"explanation" jsonb,
  	"_uuid" varchar
  );
  
  CREATE TABLE "import_runs_warnings" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"kind" "enum_import_runs_warnings_kind" NOT NULL,
  	"title" varchar NOT NULL,
  	"message" varchar NOT NULL
  );
  
  ALTER TABLE "grammar_topics" ADD COLUMN "english_title" varchar;
  ALTER TABLE "grammar_topics" ADD COLUMN "order" numeric;
  ALTER TABLE "grammar_topics" ADD COLUMN "category" varchar;
  ALTER TABLE "grammar_topics" RENAME COLUMN "short_rule" TO "summary";
  ALTER TABLE "grammar_topics" ADD COLUMN "rule" varchar;
  ALTER TABLE "grammar_topics" ADD COLUMN "lifecycle_status" "enum_grammar_topics_lifecycle_status" DEFAULT 'active';
  ALTER TABLE "grammar_topics" ADD COLUMN "first_batch" numeric;
  ALTER TABLE "grammar_topics" ADD COLUMN "sentence_share" numeric;
  ALTER TABLE "grammar_topics" ADD COLUMN "import_key" varchar;
  ALTER TABLE "grammar_topics" ADD COLUMN "import_fingerprint" varchar;
  ALTER TABLE "grammar_topics" ADD COLUMN "edited" boolean DEFAULT false;
  ALTER TABLE "grammar_topics" ADD COLUMN "open_import_conflict" boolean DEFAULT false;
  ALTER TABLE "grammar_topics" ADD COLUMN "archived_by_import" boolean DEFAULT false;
  ALTER TABLE "grammar_topics_rels" ADD COLUMN "grammar_topics_id" integer;
  ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_english_title" varchar;
  ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_order" numeric;
  ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_category" varchar;
  ALTER TABLE "_grammar_topics_v" RENAME COLUMN "version_short_rule" TO "version_summary";
  ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_rule" varchar;
  ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_lifecycle_status" "enum__grammar_topics_v_version_lifecycle_status" DEFAULT 'active';
  ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_first_batch" numeric;
  ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_sentence_share" numeric;
  ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_import_key" varchar;
  ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_import_fingerprint" varchar;
  ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_edited" boolean DEFAULT false;
  ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_open_import_conflict" boolean DEFAULT false;
  ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_archived_by_import" boolean DEFAULT false;
  ALTER TABLE "_grammar_topics_v_rels" ADD COLUMN "grammar_topics_id" integer;
  ALTER TABLE "import_runs_rels" ADD COLUMN "grammar_topics_id" integer;
  ALTER TABLE "import_runs_rels" ADD COLUMN "scenarios_id" integer;
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "grammar_topics_id" integer;
  ALTER TABLE "grammar_topics_links" ADD CONSTRAINT "grammar_topics_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grammar_topics"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "grammar_topics_english_explanations" ADD CONSTRAINT "grammar_topics_english_explanations_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grammar_topics"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_grammar_topics_v_version_links" ADD CONSTRAINT "_grammar_topics_v_version_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_grammar_topics_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_grammar_topics_v_version_english_explanations" ADD CONSTRAINT "_grammar_topics_v_version_english_explanations_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_grammar_topics_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_runs_warnings" ADD CONSTRAINT "import_runs_warnings_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."import_runs"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "grammar_topics_links_order_idx" ON "grammar_topics_links" USING btree ("_order");
  CREATE INDEX "grammar_topics_links_parent_id_idx" ON "grammar_topics_links" USING btree ("_parent_id");
  CREATE INDEX "grammar_topics_english_explanations_order_idx" ON "grammar_topics_english_explanations" USING btree ("_order");
  CREATE INDEX "grammar_topics_english_explanations_parent_id_idx" ON "grammar_topics_english_explanations" USING btree ("_parent_id");
  CREATE INDEX "_grammar_topics_v_version_links_order_idx" ON "_grammar_topics_v_version_links" USING btree ("_order");
  CREATE INDEX "_grammar_topics_v_version_links_parent_id_idx" ON "_grammar_topics_v_version_links" USING btree ("_parent_id");
  CREATE INDEX "_grammar_topics_v_version_english_explanations_order_idx" ON "_grammar_topics_v_version_english_explanations" USING btree ("_order");
  CREATE INDEX "_grammar_topics_v_version_english_explanations_parent_id_idx" ON "_grammar_topics_v_version_english_explanations" USING btree ("_parent_id");
  CREATE INDEX "import_runs_warnings_order_idx" ON "import_runs_warnings" USING btree ("_order");
  CREATE INDEX "import_runs_warnings_parent_id_idx" ON "import_runs_warnings" USING btree ("_parent_id");
  ALTER TABLE "grammar_topics_rels" ADD CONSTRAINT "grammar_topics_rels_grammar_topics_fk" FOREIGN KEY ("grammar_topics_id") REFERENCES "public"."grammar_topics"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_grammar_topics_v_rels" ADD CONSTRAINT "_grammar_topics_v_rels_grammar_topics_fk" FOREIGN KEY ("grammar_topics_id") REFERENCES "public"."grammar_topics"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_runs_rels" ADD CONSTRAINT "import_runs_rels_grammar_topics_fk" FOREIGN KEY ("grammar_topics_id") REFERENCES "public"."grammar_topics"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_runs_rels" ADD CONSTRAINT "import_runs_rels_scenarios_fk" FOREIGN KEY ("scenarios_id") REFERENCES "public"."scenarios"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_grammar_topics_fk" FOREIGN KEY ("grammar_topics_id") REFERENCES "public"."grammar_topics"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "grammar_topics_order_idx" ON "grammar_topics" USING btree ("order");
  CREATE INDEX "grammar_topics_category_idx" ON "grammar_topics" USING btree ("category");
  CREATE INDEX "grammar_topics_lifecycle_status_idx" ON "grammar_topics" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "grammar_topics_import_key_idx" ON "grammar_topics" USING btree ("import_key");
  CREATE INDEX "grammar_topics_edited_idx" ON "grammar_topics" USING btree ("edited");
  CREATE INDEX "grammar_topics_open_import_conflict_idx" ON "grammar_topics" USING btree ("open_import_conflict");
  CREATE INDEX "grammar_topics_rels_grammar_topics_id_idx" ON "grammar_topics_rels" USING btree ("grammar_topics_id");
  CREATE INDEX "_grammar_topics_v_version_version_order_idx" ON "_grammar_topics_v" USING btree ("version_order");
  CREATE INDEX "_grammar_topics_v_version_version_category_idx" ON "_grammar_topics_v" USING btree ("version_category");
  CREATE INDEX "_grammar_topics_v_version_version_lifecycle_status_idx" ON "_grammar_topics_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_grammar_topics_v_version_version_import_key_idx" ON "_grammar_topics_v" USING btree ("version_import_key");
  CREATE INDEX "_grammar_topics_v_version_version_edited_idx" ON "_grammar_topics_v" USING btree ("version_edited");
  CREATE INDEX "_grammar_topics_v_version_version_open_import_conflict_idx" ON "_grammar_topics_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_grammar_topics_v_rels_grammar_topics_id_idx" ON "_grammar_topics_v_rels" USING btree ("grammar_topics_id");
  CREATE INDEX "import_runs_rels_grammar_topics_id_idx" ON "import_runs_rels" USING btree ("grammar_topics_id");
  CREATE INDEX "import_runs_rels_scenarios_id_idx" ON "import_runs_rels" USING btree ("scenarios_id");
  CREATE INDEX "import_conflicts_rels_grammar_topics_id_idx" ON "import_conflicts_rels" USING btree ("grammar_topics_id");
  -- Stored topics keep their data: the German name stands in for the
  -- English title, and the one English explanation becomes the first of the
  -- explanations. (Row ids: 24 hex characters, like Payload's own.)
  UPDATE "grammar_topics" SET "english_title" = "name" WHERE "english_title" IS NULL;
  UPDATE "_grammar_topics_v" SET "version_english_title" = "version_name" WHERE "version_english_title" IS NULL;
  INSERT INTO "grammar_topics_english_explanations" ("_order", "_parent_id", "id", "explanation")
    SELECT 1, "id", substr(md5(random()::text || "id"::text), 1, 24), "english_explanation"
    FROM "grammar_topics" WHERE "english_explanation" IS NOT NULL;
  INSERT INTO "_grammar_topics_v_version_english_explanations" ("_order", "_parent_id", "explanation", "_uuid")
    SELECT 1, "id", "version_english_explanation", substr(md5(random()::text || "id"::text), 1, 24)
    FROM "_grammar_topics_v" WHERE "version_english_explanation" IS NOT NULL;
  ALTER TABLE "grammar_topics" DROP COLUMN "english_explanation";
  ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_english_explanation";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "grammar_topics" ADD COLUMN "english_explanation" jsonb;
  ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_english_explanation" jsonb;
  UPDATE "grammar_topics" SET "english_explanation" = e."explanation"
    FROM "grammar_topics_english_explanations" e
    WHERE e."_parent_id" = "grammar_topics"."id"
      AND e."_order" = (SELECT min("_order") FROM "grammar_topics_english_explanations" WHERE "_parent_id" = "grammar_topics"."id");
  UPDATE "_grammar_topics_v" SET "version_english_explanation" = e."explanation"
    FROM "_grammar_topics_v_version_english_explanations" e
    WHERE e."_parent_id" = "_grammar_topics_v"."id"
      AND e."_order" = (SELECT min("_order") FROM "_grammar_topics_v_version_english_explanations" WHERE "_parent_id" = "_grammar_topics_v"."id");
  -- The old enums hold no grammar topics: rows about them go.
  DELETE FROM "import_runs_counts" WHERE "collection" = 'grammar-topics';
  DELETE FROM "import_runs_conflicts" WHERE "collection" = 'grammar-topics';
  DELETE FROM "import_runs_archived" WHERE "collection" = 'grammar-topics';
  DELETE FROM "import_conflicts" WHERE "collection" = 'grammar-topics';
   ALTER TABLE "grammar_topics_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "grammar_topics_english_explanations" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_grammar_topics_v_version_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_grammar_topics_v_version_english_explanations" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "import_runs_warnings" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "grammar_topics_links" CASCADE;
  DROP TABLE "grammar_topics_english_explanations" CASCADE;
  DROP TABLE "_grammar_topics_v_version_links" CASCADE;
  DROP TABLE "_grammar_topics_v_version_english_explanations" CASCADE;
  DROP TABLE "import_runs_warnings" CASCADE;
  ALTER TABLE "grammar_topics_rels" DROP CONSTRAINT "grammar_topics_rels_grammar_topics_fk";
  
  ALTER TABLE "_grammar_topics_v_rels" DROP CONSTRAINT "_grammar_topics_v_rels_grammar_topics_fk";
  
  ALTER TABLE "import_runs_rels" DROP CONSTRAINT "import_runs_rels_grammar_topics_fk";
  
  ALTER TABLE "import_runs_rels" DROP CONSTRAINT "import_runs_rels_scenarios_fk";
  
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT "import_conflicts_rels_grammar_topics_fk";
  
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_counts_collection";
  CREATE TYPE "public"."enum_import_runs_counts_collection" AS ENUM('gender-rules', 'words', 'batches', 'cefr-milestones');
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_counts_collection" USING "collection"::"public"."enum_import_runs_counts_collection";
  ALTER TABLE "import_runs_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_conflicts_collection";
  CREATE TYPE "public"."enum_import_runs_conflicts_collection" AS ENUM('gender-rules', 'words', 'batches');
  ALTER TABLE "import_runs_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_conflicts_collection" USING "collection"::"public"."enum_import_runs_conflicts_collection";
  ALTER TABLE "import_runs_archived" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_archived_collection";
  CREATE TYPE "public"."enum_import_runs_archived_collection" AS ENUM('gender-rules', 'words', 'batches');
  ALTER TABLE "import_runs_archived" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_archived_collection" USING "collection"::"public"."enum_import_runs_archived_collection";
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('gender-rules', 'words', 'batches');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "grammar_topics_order_idx";
  DROP INDEX "grammar_topics_category_idx";
  DROP INDEX "grammar_topics_lifecycle_status_idx";
  DROP INDEX "grammar_topics_import_key_idx";
  DROP INDEX "grammar_topics_edited_idx";
  DROP INDEX "grammar_topics_open_import_conflict_idx";
  DROP INDEX "grammar_topics_rels_grammar_topics_id_idx";
  DROP INDEX "_grammar_topics_v_version_version_order_idx";
  DROP INDEX "_grammar_topics_v_version_version_category_idx";
  DROP INDEX "_grammar_topics_v_version_version_lifecycle_status_idx";
  DROP INDEX "_grammar_topics_v_version_version_import_key_idx";
  DROP INDEX "_grammar_topics_v_version_version_edited_idx";
  DROP INDEX "_grammar_topics_v_version_version_open_import_conflict_idx";
  DROP INDEX "_grammar_topics_v_rels_grammar_topics_id_idx";
  DROP INDEX "import_runs_rels_grammar_topics_id_idx";
  DROP INDEX "import_runs_rels_scenarios_id_idx";
  DROP INDEX "import_conflicts_rels_grammar_topics_id_idx";
  ALTER TABLE "grammar_topics" RENAME COLUMN "summary" TO "short_rule";
  ALTER TABLE "_grammar_topics_v" RENAME COLUMN "version_summary" TO "version_short_rule";
  ALTER TABLE "grammar_topics" DROP COLUMN "english_title";
  ALTER TABLE "grammar_topics" DROP COLUMN "order";
  ALTER TABLE "grammar_topics" DROP COLUMN "category";
  ALTER TABLE "grammar_topics" DROP COLUMN "rule";
  ALTER TABLE "grammar_topics" DROP COLUMN "lifecycle_status";
  ALTER TABLE "grammar_topics" DROP COLUMN "first_batch";
  ALTER TABLE "grammar_topics" DROP COLUMN "sentence_share";
  ALTER TABLE "grammar_topics" DROP COLUMN "import_key";
  ALTER TABLE "grammar_topics" DROP COLUMN "import_fingerprint";
  ALTER TABLE "grammar_topics" DROP COLUMN "edited";
  ALTER TABLE "grammar_topics" DROP COLUMN "open_import_conflict";
  ALTER TABLE "grammar_topics" DROP COLUMN "archived_by_import";
  ALTER TABLE "grammar_topics_rels" DROP COLUMN "grammar_topics_id";
  ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_english_title";
  ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_order";
  ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_category";
  ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_rule";
  ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_lifecycle_status";
  ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_first_batch";
  ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_sentence_share";
  ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_import_key";
  ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_import_fingerprint";
  ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_edited";
  ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_open_import_conflict";
  ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_archived_by_import";
  ALTER TABLE "_grammar_topics_v_rels" DROP COLUMN "grammar_topics_id";
  ALTER TABLE "import_runs_rels" DROP COLUMN "grammar_topics_id";
  ALTER TABLE "import_runs_rels" DROP COLUMN "scenarios_id";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "grammar_topics_id";
  DROP TYPE "public"."enum_grammar_topics_lifecycle_status";
  DROP TYPE "public"."enum__grammar_topics_v_version_lifecycle_status";
  DROP TYPE "public"."enum_import_runs_warnings_kind";`)
}
