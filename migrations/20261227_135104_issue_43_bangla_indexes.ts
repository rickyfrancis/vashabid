import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'
import type { SQL } from '@payloadcms/db-postgres/drizzle'

/** The migration's connection, or Payload's own. */
interface Database {
  execute(query: SQL): Promise<unknown>
}

/** The collections that had Bangla before this migration: their tables, and where their Bangla is. */
const withBangla: { table: string; texts?: string[]; richTexts?: string[]; rows?: [table: string, column: string][] }[] = [
  {
    table: 'words',
    texts: ['bangla_explanation', 'bangla_romanized_helper'],
    rows: [['bangla_meanings', 'meaning'], ['bangla_pronunciation_hints', 'hint'], ['bangla_common_mistakes', 'mistake']],
  },
  { table: 'grammar_topics', richTexts: ['bangla_explanation'], rows: [['bangla_common_mistakes', 'mistake'], ['examples', 'bangla_explanation']] },
  { table: 'scenarios', richTexts: ['bangla_explanation'], rows: [['bangla_cultural_notes', 'note'], ['dialogue', 'bangla_explanation']] },
  { table: 'memory_hooks', texts: ['bangla_keyword', 'bangla_scene'] },
  { table: 'topic_tags', texts: ['bangla_description'] },
]

/**
 * Gives documents and versions with Bangla their status: reviewed where they are ticked, to review where not. Such
 * reviewed Bangla has no reviewer, time or fingerprint, so this turns nothing outdated. A tick on no Bangla goes, or the
 * first text typed there would count as reviewed. Only rows with Bangla or a tick are written.
 *
 * Safe to run again: a row the app has recorded a fingerprint on is left as it is. All of its SQL is here, so that no
 * later change of the app changes what it does.
 */
export async function backfillBanglaStatus(db: Database): Promise<void> {
  const written = (value: SQL) => sql`coalesce(${value}, '') ~ '[^[:space:]]'`
  for (const { table, texts = [], richTexts = [], rows = [] } of withBangla) {
    for (const version of [false, true]) {
      const name = version ? `_${table}_v` : table
      const column = (of: string) => sql`d.${sql.identifier(version ? `version_${of}` : of)}`
      const has = sql.join(
        [
          ...texts.map((text) => written(column(text))),
          ...richTexts.map((text) => sql`coalesce(jsonb_path_exists(${column(text)}, '$.**.text ? (@ like_regex "[^[:space:]]")'), false)`),
          ...rows.map(([child, of]) => {
            const childTable = sql.identifier(version ? `_${table}_v_version_${child}` : `${table}_${child}`)
            return sql`EXISTS (SELECT 1 FROM ${childTable} AS c WHERE c."_parent_id" = d."id" AND ${written(sql`c.${sql.identifier(of)}`)})`
          }),
        ],
        sql` OR `,
      )
      const reviewed = sql.identifier(version ? 'version_review_bangla_reviewed' : 'review_bangla_reviewed')
      const status = sql.identifier(version ? 'version_review_bangla_status' : 'review_bangla_status')
      const statuses = sql.identifier(version ? `enum__${table}_v_version_review_bangla_status` : `enum_${table}_review_bangla_status`)
      await db.execute(sql`
        UPDATE ${sql.identifier(name)} AS t SET
          ${status} = (CASE WHEN NOT found."has" THEN 'missing' WHEN t.${reviewed} THEN 'reviewed' ELSE 'to-review' END)::${statuses},
          ${reviewed} = found."has" AND coalesce(t.${reviewed}, false)
        FROM (SELECT d."id", (${has}) AS "has" FROM ${sql.identifier(name)} AS d WHERE ${column('review_bangla_source_fingerprint')} IS NULL) AS found
        WHERE found."id" = t."id" AND (found."has" OR t.${reviewed})
      `)
    }
  }
}

/**
 * The long work of issue 43's migration, in a transaction of its own, which blocks no read and no sign-in: the status of
 * what has Bangla already, the indexes, which block writes to their tables while they are built, and the check of the
 * reviewer's foreign keys.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`SET LOCAL lock_timeout = '5s'`)
  // The app from before serves until the deploy restarts it and writes no status: what it saves after this gets its
  // status on its next save.
  await backfillBanglaStatus(db)
  await db.execute(sql`
    CREATE INDEX "topic_tags_review_review_bangla_reviewed_by_idx" ON "topic_tags" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_topic_tags_v_version_review_version_review_bangla_revie_idx" ON "_topic_tags_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "words_review_review_bangla_reviewed_by_idx" ON "words" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_words_v_version_review_version_review_bangla_reviewed_b_idx" ON "_words_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "memory_hooks_review_review_bangla_reviewed_by_idx" ON "memory_hooks" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_memory_hooks_v_version_review_version_review_bangla_rev_idx" ON "_memory_hooks_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "grammar_topics_review_review_bangla_reviewed_by_idx" ON "grammar_topics" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_grammar_topics_v_version_review_version_review_bangla_r_idx" ON "_grammar_topics_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "examples_review_review_bangla_reviewed_by_idx" ON "examples" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_examples_v_version_review_version_review_bangla_reviewe_idx" ON "_examples_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "reading_pool_review_review_bangla_reviewed_by_idx" ON "reading_pool" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_reading_pool_v_version_review_version_review_bangla_rev_idx" ON "_reading_pool_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "phrases_review_review_bangla_reviewed_by_idx" ON "phrases" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_phrases_v_version_review_version_review_bangla_reviewed_idx" ON "_phrases_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "scenarios_review_review_bangla_reviewed_by_idx" ON "scenarios" USING btree ("review_bangla_reviewed_by_id");
    CREATE INDEX "_scenarios_v_version_review_version_review_bangla_review_idx" ON "_scenarios_v" USING btree ("version_review_bangla_reviewed_by_id");
    CREATE INDEX "_words_v_bangla_status_idx" ON "_words_v" USING btree ("version_review_bangla_status") WHERE "_words_v"."latest";
    CREATE INDEX "_examples_v_bangla_status_idx" ON "_examples_v" USING btree ("version_review_bangla_status") WHERE "_examples_v"."latest";
    CREATE INDEX "_reading_pool_v_bangla_status_idx" ON "_reading_pool_v" USING btree ("version_review_bangla_status") WHERE "_reading_pool_v"."latest";
    CREATE INDEX "_phrases_v_bangla_status_idx" ON "_phrases_v" USING btree ("version_review_bangla_status") WHERE "_phrases_v"."latest";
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
    DROP INDEX "_words_v_bangla_status_idx";
    DROP INDEX "_phrases_v_bangla_status_idx";
    DROP INDEX "_reading_pool_v_bangla_status_idx";
    DROP INDEX "_examples_v_bangla_status_idx";
    DROP INDEX "topic_tags_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_topic_tags_v_version_review_version_review_bangla_revie_idx";
    DROP INDEX "words_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_words_v_version_review_version_review_bangla_reviewed_b_idx";
    DROP INDEX "memory_hooks_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_memory_hooks_v_version_review_version_review_bangla_rev_idx";
    DROP INDEX "grammar_topics_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_grammar_topics_v_version_review_version_review_bangla_r_idx";
    DROP INDEX "examples_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_examples_v_version_review_version_review_bangla_reviewe_idx";
    DROP INDEX "reading_pool_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_reading_pool_v_version_review_version_review_bangla_rev_idx";
    DROP INDEX "phrases_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_phrases_v_version_review_version_review_bangla_reviewed_idx";
    DROP INDEX "scenarios_review_review_bangla_reviewed_by_idx";
    DROP INDEX "_scenarios_v_version_review_version_review_bangla_review_idx";`)
}
