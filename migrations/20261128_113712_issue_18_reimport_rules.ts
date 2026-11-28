import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_import_runs_conflicts_collection" AS ENUM('words');
  CREATE TYPE "public"."enum_import_runs_archived_collection" AS ENUM('words');
  CREATE TYPE "public"."enum_import_conflicts_status" AS ENUM('open', 'taken', 'kept', 'withdrawn');
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('words');
  CREATE TABLE "import_runs_conflicts" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"collection" "enum_import_runs_conflicts_collection" NOT NULL,
  	"import_key" varchar NOT NULL,
  	"conflict_id" integer NOT NULL
  );
  
  CREATE TABLE "import_runs_archived" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"collection" "enum_import_runs_archived_collection" NOT NULL,
  	"import_key" varchar NOT NULL,
  	"edited" boolean DEFAULT false
  );
  
  CREATE TABLE "import_runs_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"words_id" integer
  );
  
  CREATE TABLE "import_conflicts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"status" "enum_import_conflicts_status" DEFAULT 'open' NOT NULL,
  	"collection" "enum_import_conflicts_collection" NOT NULL,
  	"import_key" varchar NOT NULL,
  	"incoming_values" jsonb NOT NULL,
  	"incoming_fingerprint" varchar NOT NULL,
  	"worter_version" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "import_conflicts_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"words_id" integer
  );
  
  ALTER TABLE "words" ADD COLUMN "import_fingerprint" varchar;
  ALTER TABLE "words" ADD COLUMN "edited" boolean DEFAULT false;
  ALTER TABLE "words" ADD COLUMN "open_import_conflict" boolean DEFAULT false;
  ALTER TABLE "words" ADD COLUMN "archived_by_import" boolean DEFAULT false;
  ALTER TABLE "_words_v" ADD COLUMN "version_import_fingerprint" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_edited" boolean DEFAULT false;
  ALTER TABLE "_words_v" ADD COLUMN "version_open_import_conflict" boolean DEFAULT false;
  ALTER TABLE "_words_v" ADD COLUMN "version_archived_by_import" boolean DEFAULT false;
  ALTER TABLE "import_runs_counts" ADD COLUMN "loaded" numeric DEFAULT 0 NOT NULL;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "import_conflicts_id" integer;
  ALTER TABLE "import_runs_conflicts" ADD CONSTRAINT "import_runs_conflicts_conflict_id_import_conflicts_id_fk" FOREIGN KEY ("conflict_id") REFERENCES "public"."import_conflicts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "import_runs_conflicts" ADD CONSTRAINT "import_runs_conflicts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."import_runs"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_runs_archived" ADD CONSTRAINT "import_runs_archived_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."import_runs"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_runs_rels" ADD CONSTRAINT "import_runs_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."import_runs"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_runs_rels" ADD CONSTRAINT "import_runs_rels_words_fk" FOREIGN KEY ("words_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."import_conflicts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_words_fk" FOREIGN KEY ("words_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "import_runs_conflicts_order_idx" ON "import_runs_conflicts" USING btree ("_order");
  CREATE INDEX "import_runs_conflicts_parent_id_idx" ON "import_runs_conflicts" USING btree ("_parent_id");
  CREATE INDEX "import_runs_conflicts_conflict_idx" ON "import_runs_conflicts" USING btree ("conflict_id");
  CREATE INDEX "import_runs_archived_order_idx" ON "import_runs_archived" USING btree ("_order");
  CREATE INDEX "import_runs_archived_parent_id_idx" ON "import_runs_archived" USING btree ("_parent_id");
  CREATE INDEX "import_runs_rels_order_idx" ON "import_runs_rels" USING btree ("order");
  CREATE INDEX "import_runs_rels_parent_idx" ON "import_runs_rels" USING btree ("parent_id");
  CREATE INDEX "import_runs_rels_path_idx" ON "import_runs_rels" USING btree ("path");
  CREATE INDEX "import_runs_rels_words_id_idx" ON "import_runs_rels" USING btree ("words_id");
  CREATE INDEX "import_conflicts_status_idx" ON "import_conflicts" USING btree ("status");
  CREATE INDEX "import_conflicts_collection_idx" ON "import_conflicts" USING btree ("collection");
  CREATE INDEX "import_conflicts_import_key_idx" ON "import_conflicts" USING btree ("import_key");
  CREATE INDEX "import_conflicts_updated_at_idx" ON "import_conflicts" USING btree ("updated_at");
  CREATE INDEX "import_conflicts_created_at_idx" ON "import_conflicts" USING btree ("created_at");
  CREATE INDEX "import_conflicts_rels_order_idx" ON "import_conflicts_rels" USING btree ("order");
  CREATE INDEX "import_conflicts_rels_parent_idx" ON "import_conflicts_rels" USING btree ("parent_id");
  CREATE INDEX "import_conflicts_rels_path_idx" ON "import_conflicts_rels" USING btree ("path");
  CREATE INDEX "import_conflicts_rels_words_id_idx" ON "import_conflicts_rels" USING btree ("words_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_import_conflicts_fk" FOREIGN KEY ("import_conflicts_id") REFERENCES "public"."import_conflicts"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "words_edited_idx" ON "words" USING btree ("edited");
  CREATE INDEX "words_open_import_conflict_idx" ON "words" USING btree ("open_import_conflict");
  CREATE INDEX "_words_v_version_version_edited_idx" ON "_words_v" USING btree ("version_edited");
  CREATE INDEX "_words_v_version_version_open_import_conflict_idx" ON "_words_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "payload_locked_documents_rels_import_conflicts_id_idx" ON "payload_locked_documents_rels" USING btree ("import_conflicts_id");
  -- Words imported before fingerprints (#17): nobody can tell whether they
  -- were edited, so they count as edited until an import finds them matching
  -- Wörter and stores their fingerprint.
  UPDATE "words" SET "edited" = true WHERE "import_key" IS NOT NULL AND "import_fingerprint" IS NULL;
  UPDATE "_words_v" SET "version_edited" = true WHERE "version_import_key" IS NOT NULL AND "version_import_fingerprint" IS NULL;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_import_conflicts_fk";
  ALTER TABLE "import_runs_conflicts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "import_runs_archived" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "import_runs_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "import_conflicts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "import_conflicts_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "import_runs_conflicts" CASCADE;
  DROP TABLE "import_runs_archived" CASCADE;
  DROP TABLE "import_runs_rels" CASCADE;
  DROP TABLE "import_conflicts" CASCADE;
  DROP TABLE "import_conflicts_rels" CASCADE;
  
  DROP INDEX "words_edited_idx";
  DROP INDEX "words_open_import_conflict_idx";
  DROP INDEX "_words_v_version_version_edited_idx";
  DROP INDEX "_words_v_version_version_open_import_conflict_idx";
  DROP INDEX "payload_locked_documents_rels_import_conflicts_id_idx";
  ALTER TABLE "words" DROP COLUMN "import_fingerprint";
  ALTER TABLE "words" DROP COLUMN "edited";
  ALTER TABLE "words" DROP COLUMN "open_import_conflict";
  ALTER TABLE "words" DROP COLUMN "archived_by_import";
  ALTER TABLE "_words_v" DROP COLUMN "version_import_fingerprint";
  ALTER TABLE "_words_v" DROP COLUMN "version_edited";
  ALTER TABLE "_words_v" DROP COLUMN "version_open_import_conflict";
  ALTER TABLE "_words_v" DROP COLUMN "version_archived_by_import";
  ALTER TABLE "import_runs_counts" DROP COLUMN "loaded";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "import_conflicts_id";
  DROP TYPE "public"."enum_import_runs_conflicts_collection";
  DROP TYPE "public"."enum_import_runs_archived_collection";
  DROP TYPE "public"."enum_import_conflicts_status";
  DROP TYPE "public"."enum_import_conflicts_collection";`)
}
