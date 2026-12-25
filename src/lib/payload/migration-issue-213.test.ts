// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 213's migration on a real Postgres, run as `payload migrate` runs it: every migration before it, accounts from
 * that time with and without the `exam` feature, then up, down and up again. Runs where a database server is configured.
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_213_exams_and_start_page'))

describe.skipIf(!url)('issue 213 migration: exams and the start page (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>

  /** Two earlier migrations read the words through Payload; here there are none yet. */
  const payload = { find: async () => ({ docs: [], hasNextPage: false }), logger: { info: () => {} } }
  const run = async (index: number, direction: 'down' | 'up') =>
    db.transaction(async (tx) => migrations[index][direction]({ db: tx, payload } as never))
  const lines = async (query: ReturnType<typeof sql>) => (await db.execute(query)).rows.map((row) => Object.values(row).join(' '))
  const accounts = () => lines(sql`SELECT * FROM "users" ORDER BY "id"`)
  const features = () => lines(sql`SELECT "parent_id", "value" FROM "users_features" ORDER BY "parent_id", "value"::text`)
  const exams = () => lines(sql`SELECT "parent_id", "value", "order" FROM "users_exams" ORDER BY "parent_id", "order"`)
  const startPages = () => lines(sql`SELECT "id", "start_page" FROM "users" ORDER BY "id"`)

  beforeAll(async () => {
    expect(at).toBeGreaterThan(0)
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration213_${process.pid}`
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
    // 1 has the exam feature and AI, 2 the exam feature alone, 3 AI alone, 4 nothing.
    await db.execute(sql`
      INSERT INTO "users" ("id", "email", "role", "account_status")
      VALUES (1, 'both@example.com', 'learner', 'active'), (2, 'exam@example.com', 'learner', 'suspended'),
        (3, 'ai@example.com', 'learner', 'active'), (4, 'none@example.com', 'learner', 'active')`)
    await db.execute(sql`INSERT INTO "users_features" ("order", "parent_id", "value") VALUES (1, 1, 'exam'), (2, 1, 'ai'), (1, 2, 'exam'), (1, 3, 'ai')`)
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up grants both exams to whoever had the exam feature, drops that value and starts everybody at home', async () => {
    const before = await accounts()

    await run(at, 'up')

    expect(await exams()).toEqual(['1 dtz-b1 1', '1 lid 2', '2 dtz-b1 1', '2 lid 2'])
    expect(await features()).toEqual(['1 ai', '3 ai'])
    expect(await startPages()).toEqual(['1 home', '2 home', '3 home', '4 home'])
    expect((await accounts()).map((row, index) => row.startsWith(before[index]))).toEqual([true, true, true, true])
    await expect(db.execute(sql`INSERT INTO "users_features" ("order", "parent_id", "value") VALUES (9, 4, 'exam')`)).rejects.toThrow()
  })

  test('down gives the feature back to whoever has any exam, keeps AI, and leads up again', async () => {
    // Since the migration: 2 kept only LiD, 3 was granted the DTZ, and 1 chose to start there.
    await db.execute(sql`DELETE FROM "users_exams" WHERE "parent_id" = 2 AND "value" = 'dtz-b1'`)
    await db.execute(sql`INSERT INTO "users_exams" ("order", "parent_id", "value") VALUES (1, 3, 'dtz-b1')`)
    await db.execute(sql`UPDATE "users" SET "start_page" = 'dtz-b1' WHERE "id" = 1`)

    await run(at, 'down')

    expect(await features()).toEqual(['1 ai', '1 exam', '2 exam', '3 ai', '3 exam'])
    await expect(exams()).rejects.toThrow()
    await expect(startPages()).rejects.toThrow()
    // The order within an account stays free of doubles, or Payload would read them in no fixed order.
    expect(await lines(sql`SELECT 1 FROM "users_features" GROUP BY "parent_id", "order" HAVING count(*) > 1`)).toEqual([])

    await run(at, 'up')

    expect(await exams()).toEqual(['1 dtz-b1 1', '1 lid 2', '2 dtz-b1 1', '2 lid 2', '3 dtz-b1 1', '3 lid 2'])
    expect(await features()).toEqual(['1 ai', '3 ai'])
    expect(await startPages()).toEqual(['1 home', '2 home', '3 home', '4 home'])
  })
})
