// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'
import { backfillBanglaStatus } from '../../../migrations/20261227_135104_issue_43_bangla_indexes'

/**
 * Issue 43's two migrations on a real Postgres, run as `payload migrate` runs
 * them: every migration in order, each in its own transaction, over documents
 * written as the app before them does. Runs where a database server is
 * configured.
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_43_bangla_review'))

const richText = (text: null | string) =>
  JSON.stringify({ root: { children: [{ children: text === null ? [] : [{ text, type: 'text' }], type: 'paragraph' }], type: 'root' } })

describe.skipIf(!url)('issue 43 migration: the Bangla review (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>

  /** Two earlier migrations read the words through Payload; here there are none yet. */
  const payload = { find: async () => ({ docs: [], hasNextPage: false }), logger: { info: () => {} } }
  const run = async (index: number, direction: 'down' | 'up') =>
    db.transaction(async (tx) => migrations[index][direction]({ db: tx, payload } as never))
  const rows = async (query: ReturnType<typeof sql>) => (await db.execute(query)).rows

  const reviewOf = async (table: string, version = false) => {
    const prefix = version ? 'version_' : ''
    const found = await rows(sql`
      SELECT "id", ${sql.identifier(`${prefix}review_bangla_reviewed`)} AS "reviewed", ${sql.identifier(`${prefix}review_bangla_status`)} AS "status",
        ${sql.identifier(`${prefix}review_bangla_reviewed_by_id`)} AS "by", ${sql.identifier(`${prefix}review_bangla_reviewed_at`)} AS "at",
        ${sql.identifier(`${prefix}review_bangla_source_fingerprint`)} AS "basis"
      FROM ${sql.identifier(table)} ORDER BY "id"`)
    expect(found.filter((row) => row.by !== null || row.at !== null || row.basis !== null)).toEqual([])
    return found.map(({ id, reviewed, status }) => [id, reviewed, status])
  }
  /** The file each table is stored in: a rewrite of every row gives it a new one. */
  const files = () =>
    rows(sql`SELECT relname, relfilenode FROM pg_class WHERE relname IN ('words', '_words_v', 'examples', '_examples_v', 'phrases', '_phrases_v', 'reading_pool', '_reading_pool_v') ORDER BY relname`)
  const shape = async () => ({
    columns: await rows(sql`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' ORDER BY 1, 2`),
    constraints: await rows(sql`SELECT conname, pg_get_constraintdef(oid) AS def, convalidated FROM pg_constraint WHERE connamespace = 'public'::regnamespace ORDER BY 1, 2`),
    indexes: await rows(sql`SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname`),
    types: await rows(sql`SELECT typname FROM pg_type WHERE typnamespace = 'public'::regnamespace AND typtype = 'e' ORDER BY 1`),
  })
  let before: Awaited<ReturnType<typeof shape>>
  let filesBefore: unknown
  let after: Awaited<ReturnType<typeof shape>>
  /** The words and their versions after the first migration alone. */
  let between: unknown

  beforeAll(async () => {
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration43_${process.pid}`
    const admin = drizzle({ connection: { connectionString: url!, max: 1 } })
    await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
    await admin.execute(sql.raw(`CREATE DATABASE "${name}"`))
    parsed.pathname = `/${name}`
    db = drizzle({ connection: { connectionString: parsed.toString(), max: 1 } })
    close = async () => {
      await db.$client.end()
      // Not by force: the pool ends before its connection has closed, and Postgres waits for that.
      await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
      await admin.$client.end()
    }
    expect(at).toBeGreaterThan(0)
    for (let index = 0; index < at; index++) await run(index, 'up')

    // Words: 1 ticked with Bangla, 2 with a meaning's Bangla unticked, 3 ticked with none, 4 untouched.
    await db.execute(sql`INSERT INTO "words" ("id", "headword", "bangla_explanation", "review_bangla_reviewed") VALUES (1, 'a', 'রুটি', true), (2, 'b', NULL, false), (3, 'c', '   ', true), (4, 'd', NULL, false)`)
    await db.execute(sql`INSERT INTO "words_bangla_meanings" ("_order", "_parent_id", "id", "meaning") VALUES (1, 2, 'm1', 'ভাত')`)
    // Word 4's draft has Bangla its published document does not; word 1 has one older version without.
    await db.execute(sql`INSERT INTO "_words_v" ("id", "parent_id", "version_bangla_explanation", "version_review_bangla_reviewed", "latest") VALUES (11, 1, NULL, false, false), (12, 1, 'রুটি', true, true), (13, 4, NULL, true, true)`)
    await db.execute(sql`INSERT INTO "_words_v_version_bangla_meanings" ("_order", "_parent_id", "meaning") VALUES (1, 13, 'চাল')`)

    await db.execute(sql`INSERT INTO "topic_tags" ("id", "bangla_description", "review_bangla_reviewed") VALUES (1, 'বাজার', true)`)
    await db.execute(sql`INSERT INTO "memory_hooks" ("id", "bangla_scene", "review_bangla_reviewed") VALUES (1, 'দৃশ্য', false)`)
    // A rich text with no words is no Bangla.
    await db.execute(sql`INSERT INTO "grammar_topics" ("id", "bangla_explanation", "review_bangla_reviewed") VALUES (1, ${richText('ব্যাকরণ')}::jsonb, true), (2, ${richText(null)}::jsonb, true)`)
    await db.execute(sql`INSERT INTO "scenarios" ("id", "review_bangla_reviewed") VALUES (1, true)`)
    await db.execute(sql`INSERT INTO "scenarios_dialogue" ("_order", "_parent_id", "id", "bangla_explanation") VALUES (1, 1, 'd1', 'কথা')`)

    before = await shape()
    filesBefore = await files()
    await run(at, 'up')
    between = [await reviewOf('words'), await reviewOf('_words_v', true)]
    // The app from before serves between the two, and writes no status.
    await db.execute(sql`INSERT INTO "words" ("id", "headword", "bangla_explanation", "review_bangla_reviewed") VALUES (5, 'e', 'নদী', true)`)
    await db.execute(sql`INSERT INTO "_words_v" ("id", "parent_id", "version_bangla_explanation", "version_review_bangla_reviewed", "latest") VALUES (14, 5, 'নদী', false, true)`)
    await run(at + 1, 'up')
    after = await shape()
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('the two are its own, in order', () => {
    expect(migrations[at + 1].name).toContain('_issue_43_bangla_indexes')
  })

  test('the first, which locks the tables against reads, writes no row', () => {
    expect(between).toEqual([
      [
        [1, true, 'missing'],
        [2, false, 'missing'],
        [3, true, 'missing'],
        [4, false, 'missing'],
      ],
      [
        [11, false, 'missing'],
        [12, true, 'missing'],
        [13, true, 'missing'],
      ],
    ])
  })

  test('up: documents with Bangla get their status, reviewed stays reviewed by nobody, and a tick on nothing goes', async () => {
    expect(await reviewOf('words')).toEqual([
      [1, true, 'reviewed'],
      [2, false, 'to-review'],
      [3, false, 'missing'],
      [4, false, 'missing'],
      // Saved between the two.
      [5, true, 'reviewed'],
    ])
    expect(await reviewOf('_words_v', true)).toEqual([
      [11, false, 'missing'],
      [12, true, 'reviewed'],
      [13, true, 'reviewed'],
      [14, false, 'to-review'],
    ])
    expect(await reviewOf('topic_tags')).toEqual([[1, true, 'reviewed']])
    expect(await reviewOf('memory_hooks')).toEqual([[1, false, 'to-review']])
    expect(await reviewOf('grammar_topics')).toEqual([
      [1, true, 'reviewed'],
      [2, false, 'missing'],
    ])
    expect(await reviewOf('scenarios')).toEqual([[1, true, 'reviewed']])
  })

  test('up: rewrites no table', async () => {
    expect(await files()).toEqual(filesBefore)
  })

  test('up: every foreign key is validated', () => {
    expect(after.constraints.filter(({ convalidated }) => !convalidated)).toEqual([])
  })

  test('up: the status is indexed only where an admin list filters many documents by it', () => {
    expect(after.indexes.map(({ indexdef }) => String(indexdef)).filter((def) => def.includes('bangla_status'))).toEqual([
      'CREATE INDEX _examples_v_bangla_status_idx ON public._examples_v USING btree (version_review_bangla_status) WHERE latest',
      'CREATE INDEX _phrases_v_bangla_status_idx ON public._phrases_v USING btree (version_review_bangla_status) WHERE latest',
      'CREATE INDEX _reading_pool_v_bangla_status_idx ON public._reading_pool_v USING btree (version_review_bangla_status) WHERE latest',
      'CREATE INDEX _words_v_bangla_status_idx ON public._words_v USING btree (version_review_bangla_status) WHERE latest',
    ])
  })

  test('the backfill run again leaves what the app has recorded since', async () => {
    await db.execute(sql`UPDATE "words" SET "review_bangla_status" = 'outdated', "review_bangla_source_fingerprint" = 'reviewed-against' WHERE "id" = 1`)
    await backfillBanglaStatus(db)
    expect(await rows(sql`SELECT "review_bangla_status" AS "status" FROM "words" WHERE "id" = 1`)).toEqual([{ status: 'outdated' }])
    await db.execute(sql`UPDATE "words" SET "review_bangla_status" = 'reviewed', "review_bangla_source_fingerprint" = NULL WHERE "id" = 1`)
  })

  test('down takes back everything it added, and up runs again', async () => {
    await run(at + 1, 'down')
    await run(at, 'down')
    expect(await shape()).toEqual(before)
    await run(at, 'up')
    await run(at + 1, 'up')
    expect(await shape()).toEqual(after)
  })
})
