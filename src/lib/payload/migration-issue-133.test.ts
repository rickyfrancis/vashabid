// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 133's migration on a real Postgres, run as `payload migrate` runs it:
 * every migration before it, then up, down and up again. Runs where a
 * database server is configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_133_voice_samples'))

describe.skipIf(!url)('issue 133 migration: voice samples (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>

  /** Two earlier migrations read the words through Payload; here there are none yet. */
  const payload = { find: async () => ({ docs: [], hasNextPage: false }), logger: { info: () => {} } }
  const run = async (index: number, direction: 'down' | 'up') =>
    db.transaction(async (tx) => migrations[index][direction]({ db: tx, payload } as never))
  /** Every column, index, constraint and enum value there is. */
  const schema = async () =>
    (
      await db.execute(sql`
        SELECT format('%s.%s %s', table_name, column_name, data_type) AS "part" FROM information_schema.columns WHERE table_schema = 'public'
        UNION ALL SELECT indexdef FROM pg_indexes WHERE schemaname = 'public'
        UNION ALL SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = 'public'::regnamespace
        UNION ALL SELECT format('%s: %s', enumtypid::regtype, enumlabel) FROM pg_enum
        ORDER BY 1
      `)
    ).rows

  beforeAll(async () => {
    expect(at).toBeGreaterThan(0)
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration133_${process.pid}`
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
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up keeps samples, no file twice; down leaves the schema as it was, and up works again', async () => {
    const before = await schema()
    const send = (step: string, file: string) =>
      db.execute(sql`
        INSERT INTO "voice_samples" ("learner_id", "step", "file", "type", "bytes", "seconds", "agreed_at", "sent_at")
        VALUES (1, ${step}, ${file}, 'audio/webm', 1652, 1, now(), now())
      `)

    await run(at, 'up')
    const after = await schema()
    await send('read-aloud', 'a.webm')
    await send('weekend', 'b.webm')
    await expect(send('introduction', 'a.webm')).rejects.toThrow()

    await run(at, 'down')
    expect(await schema()).toEqual(before)

    await run(at, 'up')
    expect(await schema()).toEqual(after)
  })
})
