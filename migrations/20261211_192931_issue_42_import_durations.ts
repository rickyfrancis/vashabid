import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "import_runs_counts" ADD COLUMN "duration_ms" numeric;
  ALTER TABLE "import_runs" ADD COLUMN "prepare_duration_ms" numeric;
  ALTER TABLE "import_runs" ADD COLUMN "bundle_duration_ms" numeric;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "import_runs_counts" DROP COLUMN "duration_ms";
  ALTER TABLE "import_runs" DROP COLUMN "prepare_duration_ms";
  ALTER TABLE "import_runs" DROP COLUMN "bundle_duration_ms";`)
}
