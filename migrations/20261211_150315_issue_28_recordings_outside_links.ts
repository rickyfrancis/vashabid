import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_outside_links_templates_kind" AS ENUM('dictionary', 'corpus', 'video', 'translation', 'audio');
  CREATE TYPE "public"."enum__outside_links_v_version_templates_kind" AS ENUM('dictionary', 'corpus', 'video', 'translation', 'audio');
  ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'outside-links';
  CREATE TABLE "outside_links_templates" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"kind" "enum_outside_links_templates_kind" NOT NULL,
  	"url_pattern" varchar NOT NULL,
  	"license_note" varchar,
  	"note" varchar,
  	"shown" boolean DEFAULT true
  );
  
  CREATE TABLE "outside_links" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "_outside_links_v_version_templates" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"kind" "enum__outside_links_v_version_templates_kind" NOT NULL,
  	"url_pattern" varchar NOT NULL,
  	"license_note" varchar,
  	"note" varchar,
  	"shown" boolean DEFAULT true,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_outside_links_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "words" ADD COLUMN "hyphenation" varchar;
  ALTER TABLE "words" ADD COLUMN "recording_url" varchar;
  ALTER TABLE "words" ADD COLUMN "dwds_url" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_hyphenation" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_recording_url" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_dwds_url" varchar;
  ALTER TABLE "outside_links_templates" ADD CONSTRAINT "outside_links_templates_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."outside_links"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_outside_links_v_version_templates" ADD CONSTRAINT "_outside_links_v_version_templates_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_outside_links_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "outside_links_templates_order_idx" ON "outside_links_templates" USING btree ("_order");
  CREATE INDEX "outside_links_templates_parent_id_idx" ON "outside_links_templates" USING btree ("_parent_id");
  CREATE INDEX "_outside_links_v_version_templates_order_idx" ON "_outside_links_v_version_templates" USING btree ("_order");
  CREATE INDEX "_outside_links_v_version_templates_parent_id_idx" ON "_outside_links_v_version_templates" USING btree ("_parent_id");
  CREATE INDEX "_outside_links_v_created_at_idx" ON "_outside_links_v" USING btree ("created_at");
  CREATE INDEX "_outside_links_v_updated_at_idx" ON "_outside_links_v" USING btree ("updated_at");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "outside_links_templates" CASCADE;
  DROP TABLE "outside_links" CASCADE;
  DROP TABLE "_outside_links_v_version_templates" CASCADE;
  DROP TABLE "_outside_links_v" CASCADE;
  DELETE FROM "import_runs_counts" WHERE "collection" = 'outside-links';
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_runs_counts_collection";
  CREATE TYPE "public"."enum_import_runs_counts_collection" AS ENUM('gender-rules', 'topic-tags', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'grammar-mistakes', 'learner-errors', 'false-friends', 'examples', 'reading-pool', 'graded-input-links', 'phrases', 'cefr-milestones');
  ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_runs_counts_collection" USING "collection"::"public"."enum_import_runs_counts_collection";
  ALTER TABLE "words" DROP COLUMN "hyphenation";
  ALTER TABLE "words" DROP COLUMN "recording_url";
  ALTER TABLE "words" DROP COLUMN "dwds_url";
  ALTER TABLE "_words_v" DROP COLUMN "version_hyphenation";
  ALTER TABLE "_words_v" DROP COLUMN "version_recording_url";
  ALTER TABLE "_words_v" DROP COLUMN "version_dwds_url";
  DROP TYPE "public"."enum_outside_links_templates_kind";
  DROP TYPE "public"."enum__outside_links_v_version_templates_kind";`)
}
