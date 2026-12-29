// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 256's migration on a real Postgres, run as `payload migrate` runs it: every migration before it, then up, down
 * with rows of answer sheets present, and up again. Runs where a database server is configured (CI has one; locally
 * `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_256_answer_sheet'))

describe.skipIf(!url)('issue 256 migration: the answer sheet (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>
  let url256: string

  /** Two earlier migrations read the words through Payload; here there are none yet. */
  const payload = { find: async () => ({ docs: [], hasNextPage: false }), logger: { info: () => {} } }

  const run = async (index: number, direction: 'down' | 'up') =>
    db.transaction(async (tx) => migrations[index][direction]({ db: tx, payload } as never))
  /** Every column, index, constraint, enum value, trigger and function there is. */
  const schema = async () =>
    (
      await db.execute(sql`
        SELECT format('%s.%s %s %s', table_name, column_name, data_type, column_default) AS "part" FROM information_schema.columns WHERE table_schema = 'public'
        UNION ALL SELECT indexdef FROM pg_indexes WHERE schemaname = 'public'
        UNION ALL SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = 'public'::regnamespace
        UNION ALL SELECT format('%s: %s', enumtypid::regtype, enumlabel) FROM pg_enum
        UNION ALL SELECT pg_get_triggerdef(oid) FROM pg_trigger WHERE NOT tgisinternal
        UNION ALL SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace
        ORDER BY 1
      `)
    ).rows
  const rows = async (query: ReturnType<typeof sql>) => (await db.execute(query)).rows as Record<string, unknown>[]
  const account = (id: number) => db.execute(sql`INSERT INTO "users" ("id", "email", "display_name", "role", "account_status") VALUES (${id}, ${`${id}@example.com`}, 'A', 'learner', 'active')`)
  const outsideTest = (id: number, learner: null | number) =>
    db.execute(sql`INSERT INTO "exam_outside_tests" ("id", "learner_id", "name", "source", "address", "same_as") VALUES (${id}, ${learner}, 'Modelltest', 'book', 'Musterbuch', ${`book:${id}`})`)

  beforeAll(async () => {
    expect(at).toBeGreaterThan(0)
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration256_${process.pid}`
    const admin = drizzle({ connection: { connectionString: url!, max: 1 } })
    await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
    await admin.execute(sql.raw(`CREATE DATABASE "${name}"`))
    parsed.pathname = `/${name}`
    url256 = parsed.toString()
    db = drizzle({ connection: { connectionString: parsed.toString(), max: 1 } })
    close = async () => {
      await db.$client.end()
      // Not by force: the pool ends before its connection has closed, and Postgres waits for that.
      await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
      await admin.$client.end()
    }
    for (let index = 0; index < at; index += 1) await run(index, 'up')
    await account(1)
    await db.execute(sql`INSERT INTO "exam_attempts" ("id", "learner_id", "kind", "day") VALUES (1, 1, 'paper', now()), (2, 1, 'lid', now())`)
    await db.execute(sql`INSERT INTO "exam_profiles" ("id", "learner_id") VALUES (1, 1)`)
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up gives up after a while on a locked table, changes nothing, and can be run again', async () => {
    const holder = drizzle({ connection: { connectionString: url256, max: 1 } })
    const before = await schema()
    let release = () => {}
    let locked = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    const taken = new Promise<void>((resolve) => (locked = resolve))
    // As a learner's long read would hold it.
    const holding = holder.transaction(async (tx) => {
      await tx.execute(sql`SELECT * FROM "exam_attempts"`)
      locked()
      await held
    })
    try {
      await taken
      await expect(run(at, 'up')).rejects.toMatchObject({ cause: { code: '55P03' } })
    } finally {
      release()
      await holding
      await holder.$client.end()
    }
    expect(await schema()).toEqual(before)
  }, 60_000)

  test('up keeps what is there; down works with sheets present and takes only what the old app cannot hold', async () => {
    const before = await schema()
    await run(at, 'up')
    // The app from before the sheets serves while a deploy migrates.
    await db.execute(sql`INSERT INTO "exam_attempts" ("id", "learner_id", "kind", "day") VALUES (3, 1, 'paper', now())`)
    await outsideTest(1, 1)
    await db.execute(sql`INSERT INTO "exam_attempts" ("id", "learner_id", "kind", "day", "outside_test_id", "sheet") VALUES (4, 1, 'sheet', now(), 1, '{}'::jsonb)`)
    await db.execute(sql`UPDATE "exam_profiles" SET "sheet_name" = 'Mustermann', "sheet_look" = 'grey'`)

    await run(at, 'down')
    expect(await schema()).toEqual(before)
    expect(await rows(sql`SELECT "id", "kind"::text FROM "exam_attempts" ORDER BY "id"`)).toEqual([{ id: 1, kind: 'paper' }, { id: 2, kind: 'lid' }, { id: 3, kind: 'paper' }])
    expect(await rows(sql`SELECT "id" FROM "exam_profiles"`)).toEqual([{ id: 1 }])

    await run(at, 'up')
    expect(await rows(sql`SELECT "id" FROM "exam_attempts" ORDER BY "id"`)).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }])
  }, 60_000)

  test('a learner’s outside tests go with their account, whatever code deletes it: none is left to pass for prepared', async () => {
    await account(2)
    await outsideTest(2, 2)
    await outsideTest(3, null)
    // As the app from before the sheets would after a rollback: it knows nothing of the tests.
    await db.execute(sql`DELETE FROM "users" WHERE "id" = 2`)
    expect(await rows(sql`SELECT "id" FROM "exam_outside_tests" ORDER BY "id"`)).toEqual([{ id: 3 }])
  }, 60_000)
})
