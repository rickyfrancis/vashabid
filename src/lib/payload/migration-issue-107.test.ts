// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 107's migration on a real Postgres, run as `payload migrate` runs it: every migration before it, accounts from
 * that time, then up, down and up again. Runs where a database server is configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_107_account_links'))

describe.skipIf(!url)('issue 107 migration: confirmed addresses and account links (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>

  /** Two earlier migrations read the words through Payload; here there are none yet. */
  const payload = { find: async () => ({ docs: [], hasNextPage: false }), logger: { info: () => {} } }
  const run = async (index: number, direction: 'down' | 'up') =>
    db.transaction(async (tx) => migrations[index][direction]({ db: tx, payload } as never))
  const users = async () => (await db.execute(sql`SELECT * FROM "users" ORDER BY "id"`)).rows

  beforeAll(async () => {
    expect(at).toBeGreaterThan(0)
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration107_${process.pid}`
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
    // The editor once asked Payload for a token, which it keeps as it is.
    await db.execute(sql`
      INSERT INTO "users" ("id", "email", "display_name", "role", "account_status", "salt", "hash", "reset_password_token", "reset_password_expiration")
      VALUES (1, 'learner@example.com', 'Learner', 'learner', 'active', 'salt-1', 'hash-1', NULL, NULL),
             (2, 'editor@example.com', 'Editor', 'editor', 'active', 'salt-2', 'hash-2', 'plain-token', now() + interval '1 hour'),
             (3, 'admin@example.com', 'Admin', 'admin', 'active', 'salt-3', 'hash-3', NULL, NULL)`)
    await db.execute(sql`INSERT INTO "users_sessions" ("_order", "_parent_id", "id", "created_at", "expires_at") VALUES (1, 1, 'session-1', now(), now() + interval '1 hour')`)
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up takes editors and admins as confirmed and learners as not, and leaves passwords and sessions alone', async () => {
    const before = await users()

    await run(at, 'up')

    expect(await users()).toEqual(
      before.map((user) => ({
        ...user,
        address_confirmed: user.role !== 'learner',
        password_reset_at: null,
        reset_password_expiration: null,
        reset_password_token: null,
      })),
    )
    expect((await db.execute(sql`SELECT "id" FROM "users_sessions"`)).rows).toEqual([{ id: 'session-1' }])
  })

  test('down with open links and counted emails, and up again, keep every account', async () => {
    await db.execute(sql`INSERT INTO "account_links" ("user_id", "kind", "token_hash", "expires_at") VALUES (1, 'confirm-address', 'some-hash', now())`)
    await db.execute(sql`INSERT INTO "email_counts" ("day", "sent") VALUES ('2026-12-15', 4)`)
    const before = await users()

    await run(at, 'down')
    expect(Object.keys((await users())[0])).not.toContain('address_confirmed')
    await run(at, 'up')

    expect(await users()).toEqual(before)
    expect((await db.execute(sql`SELECT * FROM "account_links"`)).rows).toEqual([])
  })
})
