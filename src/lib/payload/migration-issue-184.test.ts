// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 184's migration on a real Postgres, run as `payload migrate` runs it: every migration before it, then up, down
 * and up again, with reviews in the log. Runs where a database server is configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_184_review_log_index'))

describe.skipIf(!url)('issue 184 migration: reviews by learner and time (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>

  /** Two earlier migrations read the words through Payload; here there are none yet. */
  const payload = { find: async () => ({ docs: [], hasNextPage: false }), logger: { info: () => {} } }
  const run = async (index: number, direction: 'down' | 'up') =>
    db.transaction(async (tx) => migrations[index][direction]({ db: tx, payload } as never))
  const indexes = async () =>
    (await db.execute(sql`SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1`)).rows.map(({ indexdef }) => String(indexdef))
  const reviews = async () => (await db.execute(sql`SELECT * FROM "review_logs" ORDER BY "id"`)).rows

  beforeAll(async () => {
    expect(at).toBeGreaterThan(0)
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration184_${process.pid}`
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
    for (let index = 0; index < at; index++) await run(index, 'up')
    // The reviews alone, without the learners and cards they point at: an index does not look at those.
    await db.execute(sql`SET session_replication_role = replica`)
    for (const [number, day] of [[1, '2026-06-01'], [2, '2026-06-02']] as const) {
      await db.execute(sql`
        INSERT INTO "review_logs" ("learner_id", "card_id", "word_id", "rating", "reviewed_at", "review_number",
          "before_due", "before_state", "before_stability", "before_difficulty", "before_elapsed_days", "before_scheduled_days", "before_reps", "before_lapses", "before_learning_step",
          "after_due", "after_state", "after_stability", "after_difficulty", "after_elapsed_days", "after_scheduled_days", "after_reps", "after_lapses", "after_learning_step")
        VALUES (1, 1, 1, 'good', ${day}::timestamptz, ${number},
          ${day}::timestamptz, 'new', 0, 0, 0, 0, 0, 0, 0,
          ${day}::timestamptz, 'review', 1, 5, 0, 1, 1, 0, 0)
      `)
    }
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up adds the one index; down drops only that; the reviews stay, and up works again', async () => {
    const before = await indexes()
    const rows = await reviews()
    expect(rows).toHaveLength(2)

    await run(at, 'up')
    const after = await indexes()
    expect(after.filter((index) => !before.includes(index))).toEqual([expect.stringContaining('(learner_id, reviewed_at)')])
    expect(after).toHaveLength(before.length + 1)
    expect(await reviews()).toEqual(rows)

    await run(at, 'down')
    expect(await indexes()).toEqual(before)
    expect(await reviews()).toEqual(rows)

    await run(at, 'up')
    expect(await indexes()).toEqual(after)
  })
})
