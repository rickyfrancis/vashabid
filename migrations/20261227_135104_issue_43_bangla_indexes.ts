import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

import { backfillBanglaStatus } from './20261227_135103_issue_43_bangla_review'

/**
 * The long work of issue 43's migration, in a transaction of its own: the indexes, which block writes to their tables
 * while they are built but no read and no sign-in, and the check of the reviewer's foreign keys, which blocks neither.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`SET LOCAL lock_timeout = '5s'`)
  // What the app from before saved since the first migration.
  await backfillBanglaStatus(db)
  await db.execute(sql`
    CREATE INDEX "topic_tags_review_review_bangla_status_idx" ON "topic_tags" USING btree ("review_bangla_status");
    CREATE INDEX "topic_tags_review_review_bangla_reviewed_by_idx" ON "topic_tags" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_topic_tags_v_version_review_version_review_bangla_statu_idx" ON "_topic_tags_v" USING btree ("version_review_bangla_status");
    CREATE INDEX "_topic_tags_v_version_review_version_review_bangla_revie_idx" ON "_topic_tags_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "words_review_review_bangla_status_idx" ON "words" USING btree ("review_bangla_status");
    CREATE INDEX "words_review_review_bangla_reviewed_by_idx" ON "words" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_words_v_version_review_version_review_bangla_status_idx" ON "_words_v" USING btree ("version_review_bangla_status");
    CREATE INDEX "_words_v_version_review_version_review_bangla_reviewed_b_idx" ON "_words_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "memory_hooks_review_review_bangla_status_idx" ON "memory_hooks" USING btree ("review_bangla_status");
    CREATE INDEX "memory_hooks_review_review_bangla_reviewed_by_idx" ON "memory_hooks" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_memory_hooks_v_version_review_version_review_bangla_sta_idx" ON "_memory_hooks_v" USING btree ("version_review_bangla_status");
    CREATE INDEX "_memory_hooks_v_version_review_version_review_bangla_rev_idx" ON "_memory_hooks_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "grammar_topics_review_review_bangla_status_idx" ON "grammar_topics" USING btree ("review_bangla_status");
    CREATE INDEX "grammar_topics_review_review_bangla_reviewed_by_idx" ON "grammar_topics" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_grammar_topics_v_version_review_version_review_bangla_s_idx" ON "_grammar_topics_v" USING btree ("version_review_bangla_status");
    CREATE INDEX "_grammar_topics_v_version_review_version_review_bangla_r_idx" ON "_grammar_topics_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "examples_review_review_bangla_status_idx" ON "examples" USING btree ("review_bangla_status");
    CREATE INDEX "examples_review_review_bangla_reviewed_by_idx" ON "examples" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_examples_v_version_review_version_review_bangla_status_idx" ON "_examples_v" USING btree ("version_review_bangla_status");
    CREATE INDEX "_examples_v_version_review_version_review_bangla_reviewe_idx" ON "_examples_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "reading_pool_review_review_bangla_status_idx" ON "reading_pool" USING btree ("review_bangla_status");
    CREATE INDEX "reading_pool_review_review_bangla_reviewed_by_idx" ON "reading_pool" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_reading_pool_v_version_review_version_review_bangla_sta_idx" ON "_reading_pool_v" USING btree ("version_review_bangla_status");
    CREATE INDEX "_reading_pool_v_version_review_version_review_bangla_rev_idx" ON "_reading_pool_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "phrases_review_review_bangla_status_idx" ON "phrases" USING btree ("review_bangla_status");
    CREATE INDEX "phrases_review_review_bangla_reviewed_by_idx" ON "phrases" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_phrases_v_version_review_version_review_bangla_status_idx" ON "_phrases_v" USING btree ("version_review_bangla_status");
    CREATE INDEX "_phrases_v_version_review_version_review_bangla_reviewed_idx" ON "_phrases_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "scenarios_review_review_bangla_status_idx" ON "scenarios" USING btree ("review_bangla_status");
    CREATE INDEX "scenarios_review_review_bangla_reviewed_by_idx" ON "scenarios" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_scenarios_v_version_review_version_review_bangla_status_idx" ON "_scenarios_v" USING btree ("version_review_bangla_status");
    CREATE INDEX "_scenarios_v_version_review_version_review_bangla_review_idx" ON "_scenarios_v" USING btree ("version_review_bangla_reviewed_by_id");
    ALTER TABLE "topic_tags" VALIDATE CONSTRAINT "topic_tags_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_topic_tags_v" VALIDATE CONSTRAINT "_topic_tags_v_version_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "words" VALIDATE CONSTRAINT "words_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_words_v" VALIDATE CONSTRAINT "_words_v_version_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "memory_hooks" VALIDATE CONSTRAINT "memory_hooks_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_memory_hooks_v" VALIDATE CONSTRAINT "_memory_hooks_v_version_review_bangla_reviewed_by_i_532b9fa4_fk";
    ALTER TABLE "grammar_topics" VALIDATE CONSTRAINT "grammar_topics_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_grammar_topics_v" VALIDATE CONSTRAINT "_grammar_topics_v_version_review_bangla_reviewed_by_5f47fcee_fk";
    ALTER TABLE "examples" VALIDATE CONSTRAINT "examples_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_examples_v" VALIDATE CONSTRAINT "_examples_v_version_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "reading_pool" VALIDATE CONSTRAINT "reading_pool_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_reading_pool_v" VALIDATE CONSTRAINT "_reading_pool_v_version_review_bangla_reviewed_by_i_b16ad511_fk";
    ALTER TABLE "phrases" VALIDATE CONSTRAINT "phrases_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_phrases_v" VALIDATE CONSTRAINT "_phrases_v_version_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "scenarios" VALIDATE CONSTRAINT "scenarios_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_scenarios_v" VALIDATE CONSTRAINT "_scenarios_v_version_review_bangla_reviewed_by_id_users_id_fk";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`SET LOCAL lock_timeout = '5s'`)
  await db.execute(sql`
    DROP INDEX "topic_tags_review_review_bangla_status_idx";
    DROP INDEX "topic_tags_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_topic_tags_v_version_review_version_review_bangla_statu_idx";
    DROP INDEX "_topic_tags_v_version_review_version_review_bangla_revie_idx";
    DROP INDEX "words_review_review_bangla_status_idx";
    DROP INDEX "words_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_words_v_version_review_version_review_bangla_status_idx";
    DROP INDEX "_words_v_version_review_version_review_bangla_reviewed_b_idx";
    DROP INDEX "memory_hooks_review_review_bangla_status_idx";
    DROP INDEX "memory_hooks_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_memory_hooks_v_version_review_version_review_bangla_sta_idx";
    DROP INDEX "_memory_hooks_v_version_review_version_review_bangla_rev_idx";
    DROP INDEX "grammar_topics_review_review_bangla_status_idx";
    DROP INDEX "grammar_topics_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_grammar_topics_v_version_review_version_review_bangla_s_idx";
    DROP INDEX "_grammar_topics_v_version_review_version_review_bangla_r_idx";
    DROP INDEX "examples_review_review_bangla_status_idx";
    DROP INDEX "examples_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_examples_v_version_review_version_review_bangla_status_idx";
    DROP INDEX "_examples_v_version_review_version_review_bangla_reviewe_idx";
    DROP INDEX "reading_pool_review_review_bangla_status_idx";
    DROP INDEX "reading_pool_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_reading_pool_v_version_review_version_review_bangla_sta_idx";
    DROP INDEX "_reading_pool_v_version_review_version_review_bangla_rev_idx";
    DROP INDEX "phrases_review_review_bangla_status_idx";
    DROP INDEX "phrases_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_phrases_v_version_review_version_review_bangla_status_idx";
    DROP INDEX "_phrases_v_version_review_version_review_bangla_reviewed_idx";
    DROP INDEX "scenarios_review_review_bangla_status_idx";
    DROP INDEX "scenarios_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_scenarios_v_version_review_version_review_bangla_status_idx";
    DROP INDEX "_scenarios_v_version_review_version_review_bangla_review_idx";`)
}
