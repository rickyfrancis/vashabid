import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_words_measures_register_flag" AS ENUM('spoken', 'written', 'neutral');
  CREATE TYPE "public"."enum__words_v_version_measures_register_flag" AS ENUM('spoken', 'written', 'neutral');
  CREATE TYPE "public"."enum_batches_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__batches_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_cefr_milestones_milestones_cefr_level" AS ENUM('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
  CREATE TYPE "public"."enum__cefr_milestones_v_version_milestones_cefr_level" AS ENUM('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'batches';
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'cefr-milestones';
  ALTER TYPE "public"."enum_import_runs_conflicts_collection" ADD VALUE 'batches';
  ALTER TYPE "public"."enum_import_runs_archived_collection" ADD VALUE 'batches';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'batches';
  CREATE TABLE "batches" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"batch" numeric NOT NULL,
  	"words" numeric NOT NULL,
  	"coverage_spoken" numeric NOT NULL,
  	"gain_spoken" numeric NOT NULL,
  	"coverage_written" numeric NOT NULL,
  	"gain_written" numeric NOT NULL,
  	"lifecycle_status" "enum_batches_lifecycle_status" DEFAULT 'active' NOT NULL,
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "_batches_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_batch" numeric NOT NULL,
  	"version_words" numeric NOT NULL,
  	"version_coverage_spoken" numeric NOT NULL,
  	"version_gain_spoken" numeric NOT NULL,
  	"version_coverage_written" numeric NOT NULL,
  	"version_gain_written" numeric NOT NULL,
  	"version_lifecycle_status" "enum__batches_v_version_lifecycle_status" DEFAULT 'active' NOT NULL,
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cefr_milestones_milestones" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"cefr_level" "enum_cefr_milestones_milestones_cefr_level" NOT NULL,
  	"batch" numeric NOT NULL,
  	"rated_words" numeric NOT NULL,
  	"learnt_words" numeric NOT NULL,
  	"share" numeric NOT NULL
  );
  
  CREATE TABLE "cefr_milestones" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"import_fingerprint" varchar,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "_cefr_milestones_v_version_milestones" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"cefr_level" "enum__cefr_milestones_v_version_milestones_cefr_level" NOT NULL,
  	"batch" numeric NOT NULL,
  	"rated_words" numeric NOT NULL,
  	"learnt_words" numeric NOT NULL,
  	"share" numeric NOT NULL,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_cefr_milestones_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_import_fingerprint" varchar,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "words" ADD COLUMN "measures_frequency" numeric;
  ALTER TABLE "words" ADD COLUMN "measures_per_million" numeric;
  ALTER TABLE "words" ADD COLUMN "measures_spoken_per_million" numeric;
  ALTER TABLE "words" ADD COLUMN "measures_written_per_million" numeric;
  ALTER TABLE "words" ADD COLUMN "measures_written_rank" numeric;
  ALTER TABLE "words" ADD COLUMN "measures_register_flag" "enum_words_measures_register_flag";
  ALTER TABLE "words" ADD COLUMN "measures_coverage_spoken" numeric;
  ALTER TABLE "words" ADD COLUMN "measures_coverage_written" numeric;
  ALTER TABLE "words" ADD COLUMN "measures_coverage_share_spoken" numeric;
  ALTER TABLE "words" ADD COLUMN "measures_coverage_share_written" numeric;
  ALTER TABLE "_words_v" ADD COLUMN "version_measures_frequency" numeric;
  ALTER TABLE "_words_v" ADD COLUMN "version_measures_per_million" numeric;
  ALTER TABLE "_words_v" ADD COLUMN "version_measures_spoken_per_million" numeric;
  ALTER TABLE "_words_v" ADD COLUMN "version_measures_written_per_million" numeric;
  ALTER TABLE "_words_v" ADD COLUMN "version_measures_written_rank" numeric;
  ALTER TABLE "_words_v" ADD COLUMN "version_measures_register_flag" "enum__words_v_version_measures_register_flag";
  ALTER TABLE "_words_v" ADD COLUMN "version_measures_coverage_spoken" numeric;
  ALTER TABLE "_words_v" ADD COLUMN "version_measures_coverage_written" numeric;
  ALTER TABLE "_words_v" ADD COLUMN "version_measures_coverage_share_spoken" numeric;
  ALTER TABLE "_words_v" ADD COLUMN "version_measures_coverage_share_written" numeric;
  ALTER TABLE "import_runs_rels" ADD COLUMN "batches_id" integer;
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "batches_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "batches_id" integer;
  ALTER TABLE "_batches_v" ADD CONSTRAINT "_batches_v_parent_id_batches_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."batches"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cefr_milestones_milestones" ADD CONSTRAINT "cefr_milestones_milestones_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."cefr_milestones"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_cefr_milestones_v_version_milestones" ADD CONSTRAINT "_cefr_milestones_v_version_milestones_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_cefr_milestones_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE UNIQUE INDEX "batches_batch_idx" ON "batches" USING btree ("batch");
  CREATE INDEX "batches_lifecycle_status_idx" ON "batches" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "batches_import_key_idx" ON "batches" USING btree ("import_key");
  CREATE INDEX "batches_edited_idx" ON "batches" USING btree ("edited");
  CREATE INDEX "batches_open_import_conflict_idx" ON "batches" USING btree ("open_import_conflict");
  CREATE INDEX "batches_updated_at_idx" ON "batches" USING btree ("updated_at");
  CREATE INDEX "batches_created_at_idx" ON "batches" USING btree ("created_at");
  CREATE INDEX "_batches_v_parent_idx" ON "_batches_v" USING btree ("parent_id");
  CREATE INDEX "_batches_v_version_version_batch_idx" ON "_batches_v" USING btree ("version_batch");
  CREATE INDEX "_batches_v_version_version_lifecycle_status_idx" ON "_batches_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_batches_v_version_version_import_key_idx" ON "_batches_v" USING btree ("version_import_key");
  CREATE INDEX "_batches_v_version_version_edited_idx" ON "_batches_v" USING btree ("version_edited");
  CREATE INDEX "_batches_v_version_version_open_import_conflict_idx" ON "_batches_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_batches_v_version_version_updated_at_idx" ON "_batches_v" USING btree ("version_updated_at");
  CREATE INDEX "_batches_v_version_version_created_at_idx" ON "_batches_v" USING btree ("version_created_at");
  CREATE INDEX "_batches_v_created_at_idx" ON "_batches_v" USING btree ("created_at");
  CREATE INDEX "_batches_v_updated_at_idx" ON "_batches_v" USING btree ("updated_at");
  CREATE INDEX "cefr_milestones_milestones_order_idx" ON "cefr_milestones_milestones" USING btree ("_order");
  CREATE INDEX "cefr_milestones_milestones_parent_id_idx" ON "cefr_milestones_milestones" USING btree ("_parent_id");
  CREATE INDEX "cefr_milestones_edited_idx" ON "cefr_milestones" USING btree ("edited");
  CREATE INDEX "cefr_milestones_open_import_conflict_idx" ON "cefr_milestones" USING btree ("open_import_conflict");
  CREATE INDEX "_cefr_milestones_v_version_milestones_order_idx" ON "_cefr_milestones_v_version_milestones" USING btree ("_order");
  CREATE INDEX "_cefr_milestones_v_version_milestones_parent_id_idx" ON "_cefr_milestones_v_version_milestones" USING btree ("_parent_id");
  CREATE INDEX "_cefr_milestones_v_version_version_edited_idx" ON "_cefr_milestones_v" USING btree ("version_edited");
  CREATE INDEX "_cefr_milestones_v_version_version_open_import_conflict_idx" ON "_cefr_milestones_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_cefr_milestones_v_created_at_idx" ON "_cefr_milestones_v" USING btree ("created_at");
  CREATE INDEX "_cefr_milestones_v_updated_at_idx" ON "_cefr_milestones_v" USING btree ("updated_at");
  ALTER TABLE "import_runs_rels" ADD CONSTRAINT "import_runs_rels_batches_fk" FOREIGN KEY ("batches_id") REFERENCES "public"."batches"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_batches_fk" FOREIGN KEY ("batches_id") REFERENCES "public"."batches"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_batches_fk" FOREIGN KEY ("batches_id") REFERENCES "public"."batches"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "import_runs_rels_batches_id_idx" ON "import_runs_rels" USING btree ("batches_id");
  CREATE INDEX "import_conflicts_rels_batches_id_idx" ON "import_conflicts_rels" USING btree ("batches_id");
  CREATE INDEX "payload_locked_documents_rels_batches_id_idx" ON "payload_locked_documents_rels" USING btree ("batches_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   -- The links to batches go first: DROP TABLE … CASCADE removes them.
  ALTER TABLE "import_runs_rels" DROP CONSTRAINT "import_runs_rels_batches_fk";
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT "import_conflicts_rels_batches_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_batches_fk";
  -- Rows naming the new targets can't be cast back to the old enums.
  DELETE FROM "import_runs_counts" WHERE "collection"::text IN ('batches', 'cefr-milestones');
  DELETE FROM "import_runs_conflicts" WHERE "collection"::text IN ('batches', 'cefr-milestones');
  DELETE FROM "import_runs_archived" WHERE "collection"::text IN ('batches', 'cefr-milestones');
  DELETE FROM "import_conflicts" WHERE "collection"::text IN ('batches', 'cefr-milestones');
  ALTER TABLE "batches" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_batches_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cefr_milestones_milestones" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cefr_milestones" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_cefr_milestones_v_version_milestones" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_cefr_milestones_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "batches" CASCADE;
  DROP TABLE "_batches_v" CASCADE;
  DROP TABLE "cefr_milestones_milestones" CASCADE;
  DROP TABLE "cefr_milestones" CASCADE;
  DROP TABLE "_cefr_milestones_v_version_milestones" CASCADE;
  DROP TABLE "_cefr_milestones_v" CASCADE;
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_counts_collection";
  CREATE TYPE "public"."enum_import_runs_counts_collection" AS ENUM('words');
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_counts_collection" USING "collection"::"public"."enum_import_runs_counts_collection";
  ALTER TABLE "import_runs_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_conflicts_collection";
  CREATE TYPE "public"."enum_import_runs_conflicts_collection" AS ENUM('words');
  ALTER TABLE "import_runs_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_conflicts_collection" USING "collection"::"public"."enum_import_runs_conflicts_collection";
  ALTER TABLE "import_runs_archived" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_archived_collection";
  CREATE TYPE "public"."enum_import_runs_archived_collection" AS ENUM('words');
  ALTER TABLE "import_runs_archived" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_archived_collection" USING "collection"::"public"."enum_import_runs_archived_collection";
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('words');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "import_runs_rels_batches_id_idx";
  DROP INDEX "import_conflicts_rels_batches_id_idx";
  DROP INDEX "payload_locked_documents_rels_batches_id_idx";
  ALTER TABLE "words" DROP COLUMN "measures_frequency";
  ALTER TABLE "words" DROP COLUMN "measures_per_million";
  ALTER TABLE "words" DROP COLUMN "measures_spoken_per_million";
  ALTER TABLE "words" DROP COLUMN "measures_written_per_million";
  ALTER TABLE "words" DROP COLUMN "measures_written_rank";
  ALTER TABLE "words" DROP COLUMN "measures_register_flag";
  ALTER TABLE "words" DROP COLUMN "measures_coverage_spoken";
  ALTER TABLE "words" DROP COLUMN "measures_coverage_written";
  ALTER TABLE "words" DROP COLUMN "measures_coverage_share_spoken";
  ALTER TABLE "words" DROP COLUMN "measures_coverage_share_written";
  ALTER TABLE "_words_v" DROP COLUMN "version_measures_frequency";
  ALTER TABLE "_words_v" DROP COLUMN "version_measures_per_million";
  ALTER TABLE "_words_v" DROP COLUMN "version_measures_spoken_per_million";
  ALTER TABLE "_words_v" DROP COLUMN "version_measures_written_per_million";
  ALTER TABLE "_words_v" DROP COLUMN "version_measures_written_rank";
  ALTER TABLE "_words_v" DROP COLUMN "version_measures_register_flag";
  ALTER TABLE "_words_v" DROP COLUMN "version_measures_coverage_spoken";
  ALTER TABLE "_words_v" DROP COLUMN "version_measures_coverage_written";
  ALTER TABLE "_words_v" DROP COLUMN "version_measures_coverage_share_spoken";
  ALTER TABLE "_words_v" DROP COLUMN "version_measures_coverage_share_written";
  ALTER TABLE "import_runs_rels" DROP COLUMN "batches_id";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "batches_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "batches_id";
  DROP TYPE "public"."enum_words_measures_register_flag";
  DROP TYPE "public"."enum__words_v_version_measures_register_flag";
  DROP TYPE "public"."enum_batches_lifecycle_status";
  DROP TYPE "public"."enum__batches_v_version_lifecycle_status";
  DROP TYPE "public"."enum_cefr_milestones_milestones_cefr_level";
  DROP TYPE "public"."enum__cefr_milestones_v_version_milestones_cefr_level";`)
}
