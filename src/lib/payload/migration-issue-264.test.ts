// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 264's migration on a real Postgres, run as `payload migrate` runs it: every migration before it, then up, down
 * with rows of checked letters present, and up again. Runs where a database server is configured (CI has one; locally
 * `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_264_study_attempts'))

describe.skipIf(!url)('issue 264 migration: checked letters of study letters (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>
  let url264: string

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
  beforeAll(async () => {
    expect(at).toBeGreaterThan(0)
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration264_${process.pid}`
    const admin = drizzle({ connection: { connectionString: url!, max: 1 } })
    await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
    await admin.execute(sql.raw(`CREATE DATABASE "${name}"`))
    parsed.pathname = `/${name}`
    url264 = parsed.toString()
    db = drizzle({ connection: { connectionString: parsed.toString(), max: 1 } })
    close = async () => {
      await db.$client.end()
      // Not by force: the pool ends before its connection has closed, and Postgres waits for that.
      await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
      await admin.$client.end()
    }
    for (let index = 0; index < at; index += 1) await run(index, 'up')
    await account(1)
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up gives up after a while on a locked table, changes nothing, and can be run again', async () => {
    const holder = drizzle({ connection: { connectionString: url264, max: 1 } })
    const before = await schema()
    let release = () => {}
    let locked = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    const taken = new Promise<void>((resolve) => (locked = resolve))
    // As an open document of the admin area would hold it.
    const holding = holder.transaction(async (tx) => {
      await tx.execute(sql`SELECT * FROM "payload_locked_documents_rels"`)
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

  test('up, down with a checked letter present, and up again', async () => {
    const before = await schema()
    await run(at, 'up')
    const after = await schema()
    await db.execute(sql`INSERT INTO "exam_study_attempts" ("learner_id", "letter_key", "state", "text", "take") VALUES (1, 'heizung', 'waiting', 'Hallo', 'take-0001')`)
    await expect(db.execute(sql`INSERT INTO "exam_study_attempts" ("learner_id", "letter_key", "state", "text", "take") VALUES (1, 'heizung', 'waiting', 'Hallo', 'take-0001')`)).rejects.toMatchObject({ cause: { code: '23505' } })
    await run(at, 'down')
    expect(await schema()).toEqual(before)
    expect(await rows(sql`SELECT "id" FROM "users"`)).toEqual([{ id: 1 }])
    await run(at, 'up')
    expect(await schema()).toEqual(after)
  }, 60_000)
})
