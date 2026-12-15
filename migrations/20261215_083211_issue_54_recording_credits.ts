import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "examples" ADD COLUMN "recording_speaker" varchar;
  ALTER TABLE "examples" ADD COLUMN "recording_license" varchar;
  ALTER TABLE "examples" ADD COLUMN "recording_attribution_url" varchar;
  ALTER TABLE "_examples_v" ADD COLUMN "version_recording_speaker" varchar;
  ALTER TABLE "_examples_v" ADD COLUMN "version_recording_license" varchar;
  ALTER TABLE "_examples_v" ADD COLUMN "version_recording_attribution_url" varchar;
  ALTER TABLE "reading_pool" ADD COLUMN "recording_speaker" varchar;
  ALTER TABLE "reading_pool" ADD COLUMN "recording_license" varchar;
  ALTER TABLE "reading_pool" ADD COLUMN "recording_attribution_url" varchar;
  ALTER TABLE "_reading_pool_v" ADD COLUMN "version_recording_speaker" varchar;
  ALTER TABLE "_reading_pool_v" ADD COLUMN "version_recording_license" varchar;
  ALTER TABLE "_reading_pool_v" ADD COLUMN "version_recording_attribution_url" varchar;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "examples" DROP COLUMN "recording_speaker";
  ALTER TABLE "examples" DROP COLUMN "recording_license";
  ALTER TABLE "examples" DROP COLUMN "recording_attribution_url";
  ALTER TABLE "_examples_v" DROP COLUMN "version_recording_speaker";
  ALTER TABLE "_examples_v" DROP COLUMN "version_recording_license";
  ALTER TABLE "_examples_v" DROP COLUMN "version_recording_attribution_url";
  ALTER TABLE "reading_pool" DROP COLUMN "recording_speaker";
  ALTER TABLE "reading_pool" DROP COLUMN "recording_license";
  ALTER TABLE "reading_pool" DROP COLUMN "recording_attribution_url";
  ALTER TABLE "_reading_pool_v" DROP COLUMN "version_recording_speaker";
  ALTER TABLE "_reading_pool_v" DROP COLUMN "version_recording_license";
  ALTER TABLE "_reading_pool_v" DROP COLUMN "version_recording_attribution_url";`)
}
