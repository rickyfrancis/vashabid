import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`SET LOCAL lock_timeout = '5s'`)
  await db.execute(sql`
   ALTER TABLE "exam_tasks" ADD COLUMN "topic_idea" varchar;
  ALTER TABLE "_exam_tasks_v" ADD COLUMN "version_topic_idea" varchar;
  ALTER TABLE "exam_study_letters" ADD COLUMN "topic_idea" varchar;
  ALTER TABLE "_exam_study_letters_v" ADD COLUMN "version_topic_idea" varchar;
  ALTER TABLE "exam_strategy_pages" ADD COLUMN "page" varchar;
  ALTER TABLE "exam_strategy_pages" ADD COLUMN "order" numeric;
  ALTER TABLE "_exam_strategy_pages_v" ADD COLUMN "version_page" varchar;
  ALTER TABLE "_exam_strategy_pages_v" ADD COLUMN "version_order" numeric;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // A further page would pass for the main page without its column: the next import of the bundle brings it back. A
  // fingerprint that covers a dropped field would make its document count as edited.
  await db.execute(sql`
   DELETE FROM "_exam_strategy_pages_v" WHERE "version_page" IS NOT NULL OR "parent_id" IN (SELECT "id" FROM "exam_strategy_pages" WHERE "page" IS NOT NULL);
  DELETE FROM "exam_strategy_pages" WHERE "page" IS NOT NULL;
  UPDATE "exam_tasks" SET "import_fingerprint" = NULL, "import_fingerprint_fields" = NULL WHERE "import_fingerprint_fields" @> '["topicIdea"]'::jsonb;
  UPDATE "_exam_tasks_v" SET "version_import_fingerprint" = NULL, "version_import_fingerprint_fields" = NULL WHERE "version_import_fingerprint_fields" @> '["topicIdea"]'::jsonb;
  UPDATE "exam_study_letters" SET "import_fingerprint" = NULL, "import_fingerprint_fields" = NULL WHERE "import_fingerprint_fields" @> '["topicIdea"]'::jsonb;
  UPDATE "_exam_study_letters_v" SET "version_import_fingerprint" = NULL, "version_import_fingerprint_fields" = NULL WHERE "version_import_fingerprint_fields" @> '["topicIdea"]'::jsonb;   ALTER TABLE "exam_tasks" DROP COLUMN "topic_idea";
  ALTER TABLE "_exam_tasks_v" DROP COLUMN "version_topic_idea";
  ALTER TABLE "exam_study_letters" DROP COLUMN "topic_idea";
  ALTER TABLE "_exam_study_letters_v" DROP COLUMN "version_topic_idea";
  ALTER TABLE "exam_strategy_pages" DROP COLUMN "page";
  ALTER TABLE "exam_strategy_pages" DROP COLUMN "order";
  ALTER TABLE "_exam_strategy_pages_v" DROP COLUMN "version_page";
  ALTER TABLE "_exam_strategy_pages_v" DROP COLUMN "version_order";`)
}
