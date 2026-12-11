import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'cefr-milestones';
  ALTER TABLE "import_conflicts" ADD COLUMN "resolved_by_id" integer;
  ALTER TABLE "import_conflicts" ADD COLUMN "resolved_at" timestamp(3) with time zone;
  ALTER TABLE "import_conflicts" ADD CONSTRAINT "import_conflicts_resolved_by_id_users_id_fk" FOREIGN KEY ("resolved_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "import_conflicts_resolved_by_idx" ON "import_conflicts" USING btree ("resolved_by_id");`)
}

/**
 * Hand-patched: before #19 an import conflict could not be on a global, so
 * those conflicts are deleted before the collection enum is narrowed (the
 * cast would fail on them). Their global keeps its open-conflict flag; the
 * next import clears it or raises it again.
 */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "import_conflicts" DROP CONSTRAINT "import_conflicts_resolved_by_id_users_id_fk";
  DELETE FROM "import_conflicts" WHERE "collection" = 'cefr-milestones';
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('gender-rules', 'topic-tags', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'grammar-mistakes', 'learner-errors', 'false-friends', 'examples', 'reading-pool', 'graded-input-links', 'phrases');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "import_conflicts_resolved_by_idx";
  ALTER TABLE "import_conflicts" DROP COLUMN "resolved_by_id";
  ALTER TABLE "import_conflicts" DROP COLUMN "resolved_at";`)
}
