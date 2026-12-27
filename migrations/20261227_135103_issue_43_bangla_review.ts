import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'
import type { SQL } from '@payloadcms/db-postgres/drizzle'

/**
 * The Bangla fields and review record of issue 43 (ADR 0013), the first of two migrations: the columns, whose constant
 * defaults rewrite no row, the status of what has Bangla already, and the reviewer's foreign keys, unchecked. This one
 * locks tables against reads, so it does nothing that takes long; `issue_43_bangla_indexes` does the rest.
 *
 * All of its SQL is here, so that no later change of the app changes what it does.
 */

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
 * Safe to run again: a row the app has recorded a fingerprint on is left as it is. The app from before serves while a
 * deploy migrates and writes no status, so the second migration runs this once more.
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

export async function up({ db }: MigrateUpArgs): Promise<void> {
  // These tables are read by learners. Better to fail than to wait, with every later reader waiting behind: the
  // migration is one transaction, so a timeout leaves the database as it was, and `pnpm migrate` can be run again.
  await db.execute(sql`SET LOCAL lock_timeout = '5s'`)
  await db.execute(sql`
    CREATE TYPE "public"."enum_topic_tags_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum__topic_tags_v_version_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum_words_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum__words_v_version_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum_memory_hooks_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum__memory_hooks_v_version_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum_grammar_topics_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum__grammar_topics_v_version_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum_examples_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum__examples_v_version_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum_reading_pool_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum__reading_pool_v_version_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum_phrases_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum__phrases_v_version_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum_scenarios_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    CREATE TYPE "public"."enum__scenarios_v_version_review_bangla_status" AS ENUM('missing', 'to-review', 'reviewed', 'outdated');
    ALTER TABLE "topic_tags" ADD COLUMN "review_bangla_status" "enum_topic_tags_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "topic_tags" ADD COLUMN "review_bangla_reviewed_by_id" integer;
    ALTER TABLE "topic_tags" ADD COLUMN "review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "topic_tags" ADD COLUMN "review_bangla_source_fingerprint" varchar;
    ALTER TABLE "_topic_tags_v" ADD COLUMN "version_review_bangla_status" "enum__topic_tags_v_version_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "_topic_tags_v" ADD COLUMN "version_review_bangla_reviewed_by_id" integer;
    ALTER TABLE "_topic_tags_v" ADD COLUMN "version_review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "_topic_tags_v" ADD COLUMN "version_review_bangla_source_fingerprint" varchar;
    ALTER TABLE "words" ADD COLUMN "review_bangla_status" "enum_words_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "words" ADD COLUMN "review_bangla_reviewed_by_id" integer;
    ALTER TABLE "words" ADD COLUMN "review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "words" ADD COLUMN "review_bangla_source_fingerprint" varchar;
    ALTER TABLE "_words_v" ADD COLUMN "version_review_bangla_status" "enum__words_v_version_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "_words_v" ADD COLUMN "version_review_bangla_reviewed_by_id" integer;
    ALTER TABLE "_words_v" ADD COLUMN "version_review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "_words_v" ADD COLUMN "version_review_bangla_source_fingerprint" varchar;
    ALTER TABLE "memory_hooks" ADD COLUMN "review_bangla_status" "enum_memory_hooks_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "memory_hooks" ADD COLUMN "review_bangla_reviewed_by_id" integer;
    ALTER TABLE "memory_hooks" ADD COLUMN "review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "memory_hooks" ADD COLUMN "review_bangla_source_fingerprint" varchar;
    ALTER TABLE "_memory_hooks_v" ADD COLUMN "version_review_bangla_status" "enum__memory_hooks_v_version_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "_memory_hooks_v" ADD COLUMN "version_review_bangla_reviewed_by_id" integer;
    ALTER TABLE "_memory_hooks_v" ADD COLUMN "version_review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "_memory_hooks_v" ADD COLUMN "version_review_bangla_source_fingerprint" varchar;
    ALTER TABLE "grammar_topics" ADD COLUMN "review_bangla_status" "enum_grammar_topics_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "grammar_topics" ADD COLUMN "review_bangla_reviewed_by_id" integer;
    ALTER TABLE "grammar_topics" ADD COLUMN "review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "grammar_topics" ADD COLUMN "review_bangla_source_fingerprint" varchar;
    ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_review_bangla_status" "enum__grammar_topics_v_version_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_review_bangla_reviewed_by_id" integer;
    ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_review_bangla_source_fingerprint" varchar;
    ALTER TABLE "examples" ADD COLUMN "bangla_translation" varchar;
    ALTER TABLE "examples" ADD COLUMN "review_bangla_reviewed" boolean DEFAULT false;
    ALTER TABLE "examples" ADD COLUMN "review_bangla_status" "enum_examples_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "examples" ADD COLUMN "review_bangla_reviewed_by_id" integer;
    ALTER TABLE "examples" ADD COLUMN "review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "examples" ADD COLUMN "review_bangla_source_fingerprint" varchar;
    ALTER TABLE "_examples_v" ADD COLUMN "version_bangla_translation" varchar;
    ALTER TABLE "_examples_v" ADD COLUMN "version_review_bangla_reviewed" boolean DEFAULT false;
    ALTER TABLE "_examples_v" ADD COLUMN "version_review_bangla_status" "enum__examples_v_version_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "_examples_v" ADD COLUMN "version_review_bangla_reviewed_by_id" integer;
    ALTER TABLE "_examples_v" ADD COLUMN "version_review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "_examples_v" ADD COLUMN "version_review_bangla_source_fingerprint" varchar;
    ALTER TABLE "reading_pool" ADD COLUMN "bangla_translation" varchar;
    ALTER TABLE "reading_pool" ADD COLUMN "review_bangla_reviewed" boolean DEFAULT false;
    ALTER TABLE "reading_pool" ADD COLUMN "review_bangla_status" "enum_reading_pool_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "reading_pool" ADD COLUMN "review_bangla_reviewed_by_id" integer;
    ALTER TABLE "reading_pool" ADD COLUMN "review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "reading_pool" ADD COLUMN "review_bangla_source_fingerprint" varchar;
    ALTER TABLE "_reading_pool_v" ADD COLUMN "version_bangla_translation" varchar;
    ALTER TABLE "_reading_pool_v" ADD COLUMN "version_review_bangla_reviewed" boolean DEFAULT false;
    ALTER TABLE "_reading_pool_v" ADD COLUMN "version_review_bangla_status" "enum__reading_pool_v_version_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "_reading_pool_v" ADD COLUMN "version_review_bangla_reviewed_by_id" integer;
    ALTER TABLE "_reading_pool_v" ADD COLUMN "version_review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "_reading_pool_v" ADD COLUMN "version_review_bangla_source_fingerprint" varchar;
    ALTER TABLE "phrases" ADD COLUMN "bangla_meaning" varchar;
    ALTER TABLE "phrases" ADD COLUMN "bangla_explanation" varchar;
    ALTER TABLE "phrases" ADD COLUMN "bangla_example_translation" varchar;
    ALTER TABLE "phrases" ADD COLUMN "review_bangla_reviewed" boolean DEFAULT false;
    ALTER TABLE "phrases" ADD COLUMN "review_bangla_status" "enum_phrases_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "phrases" ADD COLUMN "review_bangla_reviewed_by_id" integer;
    ALTER TABLE "phrases" ADD COLUMN "review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "phrases" ADD COLUMN "review_bangla_source_fingerprint" varchar;
    ALTER TABLE "_phrases_v" ADD COLUMN "version_bangla_meaning" varchar;
    ALTER TABLE "_phrases_v" ADD COLUMN "version_bangla_explanation" varchar;
    ALTER TABLE "_phrases_v" ADD COLUMN "version_bangla_example_translation" varchar;
    ALTER TABLE "_phrases_v" ADD COLUMN "version_review_bangla_reviewed" boolean DEFAULT false;
    ALTER TABLE "_phrases_v" ADD COLUMN "version_review_bangla_status" "enum__phrases_v_version_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "_phrases_v" ADD COLUMN "version_review_bangla_reviewed_by_id" integer;
    ALTER TABLE "_phrases_v" ADD COLUMN "version_review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "_phrases_v" ADD COLUMN "version_review_bangla_source_fingerprint" varchar;
    ALTER TABLE "scenarios" ADD COLUMN "review_bangla_status" "enum_scenarios_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "scenarios" ADD COLUMN "review_bangla_reviewed_by_id" integer;
    ALTER TABLE "scenarios" ADD COLUMN "review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "scenarios" ADD COLUMN "review_bangla_source_fingerprint" varchar;
    ALTER TABLE "_scenarios_v" ADD COLUMN "version_review_bangla_status" "enum__scenarios_v_version_review_bangla_status" DEFAULT 'missing';
    ALTER TABLE "_scenarios_v" ADD COLUMN "version_review_bangla_reviewed_by_id" integer;
    ALTER TABLE "_scenarios_v" ADD COLUMN "version_review_bangla_reviewed_at" timestamp(3) with time zone;
    ALTER TABLE "_scenarios_v" ADD COLUMN "version_review_bangla_source_fingerprint" varchar;`)
  await backfillBanglaStatus(db)
  // Last, as they block writes to users, sign-ins included, until the commit. `NOT VALID` reads no row.
  await db.execute(sql`
    ALTER TABLE "topic_tags" ADD CONSTRAINT "topic_tags_review_bangla_reviewed_by_id_users_id_fk" FOREIGN KEY ("review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "_topic_tags_v" ADD CONSTRAINT "_topic_tags_v_version_review_bangla_reviewed_by_id_users_id_fk" FOREIGN KEY ("version_review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "words" ADD CONSTRAINT "words_review_bangla_reviewed_by_id_users_id_fk" FOREIGN KEY ("review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "_words_v" ADD CONSTRAINT "_words_v_version_review_bangla_reviewed_by_id_users_id_fk" FOREIGN KEY ("version_review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "memory_hooks" ADD CONSTRAINT "memory_hooks_review_bangla_reviewed_by_id_users_id_fk" FOREIGN KEY ("review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "_memory_hooks_v" ADD CONSTRAINT "_memory_hooks_v_version_review_bangla_reviewed_by_i_532b9fa4_fk" FOREIGN KEY ("version_review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "grammar_topics" ADD CONSTRAINT "grammar_topics_review_bangla_reviewed_by_id_users_id_fk" FOREIGN KEY ("review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "_grammar_topics_v" ADD CONSTRAINT "_grammar_topics_v_version_review_bangla_reviewed_by_5f47fcee_fk" FOREIGN KEY ("version_review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "examples" ADD CONSTRAINT "examples_review_bangla_reviewed_by_id_users_id_fk" FOREIGN KEY ("review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "_examples_v" ADD CONSTRAINT "_examples_v_version_review_bangla_reviewed_by_id_users_id_fk" FOREIGN KEY ("version_review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "reading_pool" ADD CONSTRAINT "reading_pool_review_bangla_reviewed_by_id_users_id_fk" FOREIGN KEY ("review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "_reading_pool_v" ADD CONSTRAINT "_reading_pool_v_version_review_bangla_reviewed_by_i_b16ad511_fk" FOREIGN KEY ("version_review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "phrases" ADD CONSTRAINT "phrases_review_bangla_reviewed_by_id_users_id_fk" FOREIGN KEY ("review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "_phrases_v" ADD CONSTRAINT "_phrases_v_version_review_bangla_reviewed_by_id_users_id_fk" FOREIGN KEY ("version_review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_review_bangla_reviewed_by_id_users_id_fk" FOREIGN KEY ("review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
    ALTER TABLE "_scenarios_v" ADD CONSTRAINT "_scenarios_v_version_review_bangla_reviewed_by_id_users_id_fk" FOREIGN KEY ("version_review_bangla_reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`SET LOCAL lock_timeout = '5s'`)
  await db.execute(sql`
    ALTER TABLE "topic_tags" DROP CONSTRAINT "topic_tags_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_topic_tags_v" DROP CONSTRAINT "_topic_tags_v_version_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "words" DROP CONSTRAINT "words_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_words_v" DROP CONSTRAINT "_words_v_version_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "memory_hooks" DROP CONSTRAINT "memory_hooks_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_memory_hooks_v" DROP CONSTRAINT "_memory_hooks_v_version_review_bangla_reviewed_by_i_532b9fa4_fk";
    ALTER TABLE "grammar_topics" DROP CONSTRAINT "grammar_topics_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_grammar_topics_v" DROP CONSTRAINT "_grammar_topics_v_version_review_bangla_reviewed_by_5f47fcee_fk";
    ALTER TABLE "examples" DROP CONSTRAINT "examples_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_examples_v" DROP CONSTRAINT "_examples_v_version_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "reading_pool" DROP CONSTRAINT "reading_pool_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_reading_pool_v" DROP CONSTRAINT "_reading_pool_v_version_review_bangla_reviewed_by_i_b16ad511_fk";
    ALTER TABLE "phrases" DROP CONSTRAINT "phrases_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_phrases_v" DROP CONSTRAINT "_phrases_v_version_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "scenarios" DROP CONSTRAINT "scenarios_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "_scenarios_v" DROP CONSTRAINT "_scenarios_v_version_review_bangla_reviewed_by_id_users_id_fk";
    ALTER TABLE "topic_tags" DROP COLUMN "review_bangla_status";
    ALTER TABLE "topic_tags" DROP COLUMN "review_bangla_reviewed_by_id";
    ALTER TABLE "topic_tags" DROP COLUMN "review_bangla_reviewed_at";
    ALTER TABLE "topic_tags" DROP COLUMN "review_bangla_source_fingerprint";
    ALTER TABLE "_topic_tags_v" DROP COLUMN "version_review_bangla_status";
    ALTER TABLE "_topic_tags_v" DROP COLUMN "version_review_bangla_reviewed_by_id";
    ALTER TABLE "_topic_tags_v" DROP COLUMN "version_review_bangla_reviewed_at";
    ALTER TABLE "_topic_tags_v" DROP COLUMN "version_review_bangla_source_fingerprint";
    ALTER TABLE "words" DROP COLUMN "review_bangla_status";
    ALTER TABLE "words" DROP COLUMN "review_bangla_reviewed_by_id";
    ALTER TABLE "words" DROP COLUMN "review_bangla_reviewed_at";
    ALTER TABLE "words" DROP COLUMN "review_bangla_source_fingerprint";
    ALTER TABLE "_words_v" DROP COLUMN "version_review_bangla_status";
    ALTER TABLE "_words_v" DROP COLUMN "version_review_bangla_reviewed_by_id";
    ALTER TABLE "_words_v" DROP COLUMN "version_review_bangla_reviewed_at";
    ALTER TABLE "_words_v" DROP COLUMN "version_review_bangla_source_fingerprint";
    ALTER TABLE "memory_hooks" DROP COLUMN "review_bangla_status";
    ALTER TABLE "memory_hooks" DROP COLUMN "review_bangla_reviewed_by_id";
    ALTER TABLE "memory_hooks" DROP COLUMN "review_bangla_reviewed_at";
    ALTER TABLE "memory_hooks" DROP COLUMN "review_bangla_source_fingerprint";
    ALTER TABLE "_memory_hooks_v" DROP COLUMN "version_review_bangla_status";
    ALTER TABLE "_memory_hooks_v" DROP COLUMN "version_review_bangla_reviewed_by_id";
    ALTER TABLE "_memory_hooks_v" DROP COLUMN "version_review_bangla_reviewed_at";
    ALTER TABLE "_memory_hooks_v" DROP COLUMN "version_review_bangla_source_fingerprint";
    ALTER TABLE "grammar_topics" DROP COLUMN "review_bangla_status";
    ALTER TABLE "grammar_topics" DROP COLUMN "review_bangla_reviewed_by_id";
    ALTER TABLE "grammar_topics" DROP COLUMN "review_bangla_reviewed_at";
    ALTER TABLE "grammar_topics" DROP COLUMN "review_bangla_source_fingerprint";
    ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_review_bangla_status";
    ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_review_bangla_reviewed_by_id";
    ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_review_bangla_reviewed_at";
    ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_review_bangla_source_fingerprint";
    ALTER TABLE "examples" DROP COLUMN "bangla_translation";
    ALTER TABLE "examples" DROP COLUMN "review_bangla_reviewed";
    ALTER TABLE "examples" DROP COLUMN "review_bangla_status";
    ALTER TABLE "examples" DROP COLUMN "review_bangla_reviewed_by_id";
    ALTER TABLE "examples" DROP COLUMN "review_bangla_reviewed_at";
    ALTER TABLE "examples" DROP COLUMN "review_bangla_source_fingerprint";
    ALTER TABLE "_examples_v" DROP COLUMN "version_bangla_translation";
    ALTER TABLE "_examples_v" DROP COLUMN "version_review_bangla_reviewed";
    ALTER TABLE "_examples_v" DROP COLUMN "version_review_bangla_status";
    ALTER TABLE "_examples_v" DROP COLUMN "version_review_bangla_reviewed_by_id";
    ALTER TABLE "_examples_v" DROP COLUMN "version_review_bangla_reviewed_at";
    ALTER TABLE "_examples_v" DROP COLUMN "version_review_bangla_source_fingerprint";
    ALTER TABLE "reading_pool" DROP COLUMN "bangla_translation";
    ALTER TABLE "reading_pool" DROP COLUMN "review_bangla_reviewed";
    ALTER TABLE "reading_pool" DROP COLUMN "review_bangla_status";
    ALTER TABLE "reading_pool" DROP COLUMN "review_bangla_reviewed_by_id";
    ALTER TABLE "reading_pool" DROP COLUMN "review_bangla_reviewed_at";
    ALTER TABLE "reading_pool" DROP COLUMN "review_bangla_source_fingerprint";
    ALTER TABLE "_reading_pool_v" DROP COLUMN "version_bangla_translation";
    ALTER TABLE "_reading_pool_v" DROP COLUMN "version_review_bangla_reviewed";
    ALTER TABLE "_reading_pool_v" DROP COLUMN "version_review_bangla_status";
    ALTER TABLE "_reading_pool_v" DROP COLUMN "version_review_bangla_reviewed_by_id";
    ALTER TABLE "_reading_pool_v" DROP COLUMN "version_review_bangla_reviewed_at";
    ALTER TABLE "_reading_pool_v" DROP COLUMN "version_review_bangla_source_fingerprint";
    ALTER TABLE "phrases" DROP COLUMN "bangla_meaning";
    ALTER TABLE "phrases" DROP COLUMN "bangla_explanation";
    ALTER TABLE "phrases" DROP COLUMN "bangla_example_translation";
    ALTER TABLE "phrases" DROP COLUMN "review_bangla_reviewed";
    ALTER TABLE "phrases" DROP COLUMN "review_bangla_status";
    ALTER TABLE "phrases" DROP COLUMN "review_bangla_reviewed_by_id";
    ALTER TABLE "phrases" DROP COLUMN "review_bangla_reviewed_at";
    ALTER TABLE "phrases" DROP COLUMN "review_bangla_source_fingerprint";
    ALTER TABLE "_phrases_v" DROP COLUMN "version_bangla_meaning";
    ALTER TABLE "_phrases_v" DROP COLUMN "version_bangla_explanation";
    ALTER TABLE "_phrases_v" DROP COLUMN "version_bangla_example_translation";
    ALTER TABLE "_phrases_v" DROP COLUMN "version_review_bangla_reviewed";
    ALTER TABLE "_phrases_v" DROP COLUMN "version_review_bangla_status";
    ALTER TABLE "_phrases_v" DROP COLUMN "version_review_bangla_reviewed_by_id";
    ALTER TABLE "_phrases_v" DROP COLUMN "version_review_bangla_reviewed_at";
    ALTER TABLE "_phrases_v" DROP COLUMN "version_review_bangla_source_fingerprint";
    ALTER TABLE "scenarios" DROP COLUMN "review_bangla_status";
    ALTER TABLE "scenarios" DROP COLUMN "review_bangla_reviewed_by_id";
    ALTER TABLE "scenarios" DROP COLUMN "review_bangla_reviewed_at";
    ALTER TABLE "scenarios" DROP COLUMN "review_bangla_source_fingerprint";
    ALTER TABLE "_scenarios_v" DROP COLUMN "version_review_bangla_status";
    ALTER TABLE "_scenarios_v" DROP COLUMN "version_review_bangla_reviewed_by_id";
    ALTER TABLE "_scenarios_v" DROP COLUMN "version_review_bangla_reviewed_at";
    ALTER TABLE "_scenarios_v" DROP COLUMN "version_review_bangla_source_fingerprint";
    DROP TYPE "public"."enum_topic_tags_review_bangla_status";
    DROP TYPE "public"."enum__topic_tags_v_version_review_bangla_status";
    DROP TYPE "public"."enum_words_review_bangla_status";
    DROP TYPE "public"."enum__words_v_version_review_bangla_status";
    DROP TYPE "public"."enum_memory_hooks_review_bangla_status";
    DROP TYPE "public"."enum__memory_hooks_v_version_review_bangla_status";
    DROP TYPE "public"."enum_grammar_topics_review_bangla_status";
    DROP TYPE "public"."enum__grammar_topics_v_version_review_bangla_status";
    DROP TYPE "public"."enum_examples_review_bangla_status";
    DROP TYPE "public"."enum__examples_v_version_review_bangla_status";
    DROP TYPE "public"."enum_reading_pool_review_bangla_status";
    DROP TYPE "public"."enum__reading_pool_v_version_review_bangla_status";
    DROP TYPE "public"."enum_phrases_review_bangla_status";
    DROP TYPE "public"."enum__phrases_v_version_review_bangla_status";
    DROP TYPE "public"."enum_scenarios_review_bangla_status";
    DROP TYPE "public"."enum__scenarios_v_version_review_bangla_status";`)
}
