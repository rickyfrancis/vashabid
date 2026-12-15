// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 106's migration on a real Postgres, run as `payload migrate` runs it:
 * every migration before it, feedback from that time, then up, down and up
 * again. Runs where a database server is configured (CI has one; locally
 * `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_106_feedback_sender'))

describe.skipIf(!url)('issue 106 migration: the sender of feedback (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>

  /** Two earlier migrations read the words through Payload; here there are none yet. */
  const payload = { find: async () => ({ docs: [], hasNextPage: false }), logger: { info: () => {} } }
  const run = async (index: number, direction: 'down' | 'up') =>
    db.transaction(async (tx) => migrations[index][direction]({ db: tx, payload } as never))
  const feedback = async () => (await db.execute(sql`SELECT * FROM "feedback" ORDER BY "id"`)).rows

  beforeAll(async () => {
    expect(at).toBeGreaterThan(0)
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration106_${process.pid}`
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
    await db.execute(sql`INSERT INTO "users" ("id", "email", "display_name", "role", "account_status") VALUES (1, 'a@example.com', 'A', 'learner', 'active')`)
    for (const email of ['a@example.com', null]) {
      await db.execute(sql`
        INSERT INTO "feedback" ("content_type", "feedback_type", "related_slug", "message", "email", "status")
        VALUES ('word', 'other', 'strand', 'The second example is missing a comma.', ${email}, 'new')`)
    }
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up guesses no sender, not even from the address of an account; down and up again keep the feedback', async () => {
    const before = await feedback()
    expect(before).toHaveLength(2)
    const withoutSender = before.map((row) => ({ ...row, sender_id: null }))

    await run(at, 'up')
    expect(await feedback()).toEqual(withoutSender)

    await db.execute(sql`UPDATE "feedback" SET "sender_id" = 1 WHERE "email" IS NULL`)
    await run(at, 'down')
    expect(await feedback()).toEqual(before)

    await run(at, 'up')
    expect(await feedback()).toEqual(withoutSender)
  })
})
