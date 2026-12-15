import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "media" ADD COLUMN "source_attribution" varchar;
  ALTER TABLE "media" ADD COLUMN "source_source_url" varchar;
  ALTER TABLE "media" ADD COLUMN "source_license_name" varchar;
  ALTER TABLE "media" ADD COLUMN "source_license_url" varchar;
  ALTER TABLE "media" ADD COLUMN "source_usage_notes" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "media" DROP COLUMN "source_attribution";
  ALTER TABLE "media" DROP COLUMN "source_source_url";
  ALTER TABLE "media" DROP COLUMN "source_license_name";
  ALTER TABLE "media" DROP COLUMN "source_license_url";
  ALTER TABLE "media" DROP COLUMN "source_usage_notes";`)
}
