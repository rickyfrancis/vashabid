import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "exam_profiles" ADD COLUMN "weekly_email" boolean DEFAULT false;
  ALTER TABLE "exam_profiles" ADD COLUMN "weekly_email_week" varchar;
  ALTER TABLE "exam_profiles" ADD COLUMN "practised" jsonb;
  ALTER TABLE "exam_profiles" ADD COLUMN "mock_skipped" timestamp(3) with time zone;
  ALTER TABLE "exam_profiles" ADD COLUMN "day_phrases" jsonb;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "exam_profiles" DROP COLUMN "weekly_email";
  ALTER TABLE "exam_profiles" DROP COLUMN "weekly_email_week";
  ALTER TABLE "exam_profiles" DROP COLUMN "practised";
  ALTER TABLE "exam_profiles" DROP COLUMN "mock_skipped";
  ALTER TABLE "exam_profiles" DROP COLUMN "day_phrases";`)
}
