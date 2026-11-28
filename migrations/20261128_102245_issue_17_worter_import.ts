import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_import_runs_counts_collection" AS ENUM('words');
  CREATE TABLE "import_runs_counts" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"collection" "enum_import_runs_counts_collection" NOT NULL,
  	"in_bundle" numeric DEFAULT 0 NOT NULL,
  	"created" numeric DEFAULT 0 NOT NULL,
  	"updated" numeric DEFAULT 0 NOT NULL,
  	"archived" numeric DEFAULT 0 NOT NULL,
  	"untouched" numeric DEFAULT 0 NOT NULL,
  	"conflicts" numeric DEFAULT 0 NOT NULL
  );
  
  CREATE TABLE "import_runs" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"worter_version" varchar NOT NULL,
  	"source_sha256" varchar NOT NULL,
  	"started_at" timestamp(3) with time zone NOT NULL,
  	"finished_at" timestamp(3) with time zone NOT NULL,
  	"duration_ms" numeric NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "words" ADD COLUMN "cefr_estimated" boolean DEFAULT false;
  ALTER TABLE "words" ADD COLUMN "rank" numeric;
  ALTER TABLE "words" ADD COLUMN "batch" numeric;
  ALTER TABLE "words" ADD COLUMN "import_key" varchar;
  ALTER TABLE "_words_v" ADD COLUMN "version_cefr_estimated" boolean DEFAULT false;
  ALTER TABLE "_words_v" ADD COLUMN "version_rank" numeric;
  ALTER TABLE "_words_v" ADD COLUMN "version_batch" numeric;
  ALTER TABLE "_words_v" ADD COLUMN "version_import_key" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "import_runs_id" integer;
  ALTER TABLE "import_runs_counts" ADD CONSTRAINT "import_runs_counts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."import_runs"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "import_runs_counts_order_idx" ON "import_runs_counts" USING btree ("_order");
  CREATE INDEX "import_runs_counts_parent_id_idx" ON "import_runs_counts" USING btree ("_parent_id");
  CREATE INDEX "import_runs_worter_version_idx" ON "import_runs" USING btree ("worter_version");
  CREATE INDEX "import_runs_updated_at_idx" ON "import_runs" USING btree ("updated_at");
  CREATE INDEX "import_runs_created_at_idx" ON "import_runs" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_import_runs_fk" FOREIGN KEY ("import_runs_id") REFERENCES "public"."import_runs"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "words_cefr_estimated_idx" ON "words" USING btree ("cefr_estimated");
  CREATE INDEX "words_rank_idx" ON "words" USING btree ("rank");
  CREATE INDEX "words_batch_idx" ON "words" USING btree ("batch");
  CREATE UNIQUE INDEX "words_import_key_idx" ON "words" USING btree ("import_key");
  CREATE INDEX "_words_v_version_version_cefr_estimated_idx" ON "_words_v" USING btree ("version_cefr_estimated");
  CREATE INDEX "_words_v_version_version_rank_idx" ON "_words_v" USING btree ("version_rank");
  CREATE INDEX "_words_v_version_version_batch_idx" ON "_words_v" USING btree ("version_batch");
  CREATE INDEX "_words_v_version_version_import_key_idx" ON "_words_v" USING btree ("version_import_key");
  CREATE INDEX "payload_locked_documents_rels_import_runs_id_idx" ON "payload_locked_documents_rels" USING btree ("import_runs_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_import_runs_fk";
  ALTER TABLE "import_runs_counts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "import_runs" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "import_runs_counts" CASCADE;
  DROP TABLE "import_runs" CASCADE;
  
  DROP INDEX "words_cefr_estimated_idx";
  DROP INDEX "words_rank_idx";
  DROP INDEX "words_batch_idx";
  DROP INDEX "words_import_key_idx";
  DROP INDEX "_words_v_version_version_cefr_estimated_idx";
  DROP INDEX "_words_v_version_version_rank_idx";
  DROP INDEX "_words_v_version_version_batch_idx";
  DROP INDEX "_words_v_version_version_import_key_idx";
  DROP INDEX "payload_locked_documents_rels_import_runs_id_idx";
  ALTER TABLE "words" DROP COLUMN "cefr_estimated";
  ALTER TABLE "words" DROP COLUMN "rank";
  ALTER TABLE "words" DROP COLUMN "batch";
  ALTER TABLE "words" DROP COLUMN "import_key";
  ALTER TABLE "_words_v" DROP COLUMN "version_cefr_estimated";
  ALTER TABLE "_words_v" DROP COLUMN "version_rank";
  ALTER TABLE "_words_v" DROP COLUMN "version_batch";
  ALTER TABLE "_words_v" DROP COLUMN "version_import_key";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "import_runs_id";
  DROP TYPE "public"."enum_import_runs_counts_collection";`)
}
