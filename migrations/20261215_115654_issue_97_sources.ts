import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_sources_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_sources_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__sources_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__sources_v_version_status" AS ENUM('draft', 'published');
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'sources' BEFORE 'cefr-milestones';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'sources' BEFORE 'cefr-milestones';
  CREATE TABLE "sources" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"url" varchar,
  	"license" varchar,
  	"attribution" varchar,
  	"order" numeric,
  	"lifecycle_status" "enum_sources_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_sources_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_sources_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_name" varchar,
  	"version_url" varchar,
  	"version_license" varchar,
  	"version_attribution" varchar,
  	"version_order" numeric,
  	"version_lifecycle_status" "enum__sources_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__sources_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  ALTER TABLE "grammar_topics_english_explanations" ADD COLUMN "source_title" varchar;
  ALTER TABLE "grammar_topics_english_explanations" ADD COLUMN "source_url" varchar;
  ALTER TABLE "grammar_topics_english_explanations" ADD COLUMN "source_license" varchar;
  ALTER TABLE "_grammar_topics_v_version_english_explanations" ADD COLUMN "source_title" varchar;
  ALTER TABLE "_grammar_topics_v_version_english_explanations" ADD COLUMN "source_url" varchar;
  ALTER TABLE "_grammar_topics_v_version_english_explanations" ADD COLUMN "source_license" varchar;
  ALTER TABLE "grammar_exercises" ADD COLUMN "source_author" varchar;
  ALTER TABLE "grammar_exercises" ADD COLUMN "source_url" varchar;
  ALTER TABLE "grammar_exercises" ADD COLUMN "source_license" varchar;
  ALTER TABLE "_grammar_exercises_v" ADD COLUMN "version_source_author" varchar;
  ALTER TABLE "_grammar_exercises_v" ADD COLUMN "version_source_url" varchar;
  ALTER TABLE "_grammar_exercises_v" ADD COLUMN "version_source_license" varchar;
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "sources_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "sources_id" integer;
  ALTER TABLE "_sources_v" ADD CONSTRAINT "_sources_v_parent_id_sources_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."sources"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "sources_order_idx" ON "sources" USING btree ("order");
  CREATE INDEX "sources_lifecycle_status_idx" ON "sources" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "sources_import_key_idx" ON "sources" USING btree ("import_key");
  CREATE INDEX "sources_edited_idx" ON "sources" USING btree ("edited");
  CREATE INDEX "sources_open_import_conflict_idx" ON "sources" USING btree ("open_import_conflict");
  CREATE INDEX "sources_updated_at_idx" ON "sources" USING btree ("updated_at");
  CREATE INDEX "sources_created_at_idx" ON "sources" USING btree ("created_at");
  CREATE INDEX "sources__status_idx" ON "sources" USING btree ("_status");
  CREATE INDEX "_sources_v_parent_idx" ON "_sources_v" USING btree ("parent_id");
  CREATE INDEX "_sources_v_version_version_order_idx" ON "_sources_v" USING btree ("version_order");
  CREATE INDEX "_sources_v_version_version_lifecycle_status_idx" ON "_sources_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_sources_v_version_version_import_key_idx" ON "_sources_v" USING btree ("version_import_key");
  CREATE INDEX "_sources_v_version_version_edited_idx" ON "_sources_v" USING btree ("version_edited");
  CREATE INDEX "_sources_v_version_version_open_import_conflict_idx" ON "_sources_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_sources_v_version_version_updated_at_idx" ON "_sources_v" USING btree ("version_updated_at");
  CREATE INDEX "_sources_v_version_version_created_at_idx" ON "_sources_v" USING btree ("version_created_at");
  CREATE INDEX "_sources_v_version_version__status_idx" ON "_sources_v" USING btree ("version__status");
  CREATE INDEX "_sources_v_created_at_idx" ON "_sources_v" USING btree ("created_at");
  CREATE INDEX "_sources_v_updated_at_idx" ON "_sources_v" USING btree ("updated_at");
  CREATE INDEX "_sources_v_latest_idx" ON "_sources_v" USING btree ("latest");
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_sources_fk" FOREIGN KEY ("sources_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_sources_fk" FOREIGN KEY ("sources_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "import_conflicts_rels_sources_id_idx" ON "import_conflicts_rels" USING btree ("sources_id");
  CREATE INDEX "payload_locked_documents_rels_sources_id_idx" ON "payload_locked_documents_rels" USING btree ("sources_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "sources" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_sources_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "sources" CASCADE;
  DROP TABLE "_sources_v" CASCADE;
  DELETE FROM "import_runs_counts" WHERE "collection" = 'sources';
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_counts_collection";
  CREATE TYPE "public"."enum_import_runs_counts_collection" AS ENUM('gender-rules', 'topic-tags', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'grammar-mistakes', 'learner-errors', 'false-friends', 'examples', 'reading-pool', 'graded-input-links', 'phrases', 'cefr-milestones', 'outside-links');
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_counts_collection" USING "collection"::"public"."enum_import_runs_counts_collection";
  DELETE FROM "import_conflicts" WHERE "collection" = 'sources';
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('gender-rules', 'topic-tags', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'grammar-mistakes', 'learner-errors', 'false-friends', 'examples', 'reading-pool', 'graded-input-links', 'phrases', 'cefr-milestones');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "import_conflicts_rels_sources_id_idx";
  DROP INDEX "payload_locked_documents_rels_sources_id_idx";
  ALTER TABLE "grammar_topics_english_explanations" DROP COLUMN "source_title";
  ALTER TABLE "grammar_topics_english_explanations" DROP COLUMN "source_url";
  ALTER TABLE "grammar_topics_english_explanations" DROP COLUMN "source_license";
  ALTER TABLE "_grammar_topics_v_version_english_explanations" DROP COLUMN "source_title";
  ALTER TABLE "_grammar_topics_v_version_english_explanations" DROP COLUMN "source_url";
  ALTER TABLE "_grammar_topics_v_version_english_explanations" DROP COLUMN "source_license";
  ALTER TABLE "grammar_exercises" DROP COLUMN "source_author";
  ALTER TABLE "grammar_exercises" DROP COLUMN "source_url";
  ALTER TABLE "grammar_exercises" DROP COLUMN "source_license";
  ALTER TABLE "_grammar_exercises_v" DROP COLUMN "version_source_author";
  ALTER TABLE "_grammar_exercises_v" DROP COLUMN "version_source_url";
  ALTER TABLE "_grammar_exercises_v" DROP COLUMN "version_source_license";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "sources_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "sources_id";
  DROP TYPE "public"."enum_sources_lifecycle_status";
  DROP TYPE "public"."enum_sources_status";
  DROP TYPE "public"."enum__sources_v_version_lifecycle_status";
  DROP TYPE "public"."enum__sources_v_version_status";`)
}
