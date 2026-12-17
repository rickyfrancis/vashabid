// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 130's migration on a real Postgres, run as `payload migrate` runs it: every migration before it, accounts and
 * links from that time, then up, down and up again. Runs where a database server is configured.
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_130_invitations_and_features'))

describe.skipIf(!url)('issue 130 migration: invitations and features (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>

  /** Two earlier migrations read the words through Payload; here there are none yet. */
  const payload = { find: async () => ({ docs: [], hasNextPage: false }), logger: { info: () => {} } }
  const run = async (index: number, direction: 'down' | 'up') =>
    db.transaction(async (tx) => migrations[index][direction]({ db: tx, payload } as never))
  const rows = async (table: string) => (await db.execute(sql`SELECT * FROM ${sql.identifier(table)} ORDER BY "id"`)).rows

  beforeAll(async () => {
    expect(at).toBeGreaterThan(0)
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration130_${process.pid}`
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
    await db.execute(sql`
      INSERT INTO "users" ("id", "email", "role", "account_status", "salt", "hash", "address_confirmed")
      VALUES (1, 'learner@example.com', 'learner', 'active', 'salt-1', 'hash-1', false), (2, 'admin@example.com', 'admin', 'active', 'salt-2', 'hash-2', true)`)
    await db.execute(sql`INSERT INTO "account_links" ("user_id", "kind", "token_hash", "expires_at") VALUES (1, 'confirm-address', 'hash-of-a-link', now())`)
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up changes no account or link, and gives nobody a feature', async () => {
    const [users, links] = [await rows('users'), await rows('account_links')]

    await run(at, 'up')

    expect([await rows('users'), await rows('account_links')]).toEqual([users, links.map((link) => ({ ...link, delivery: null }))])
    expect(await rows('users_features')).toEqual([])
  })

  test('down ends open invitations and features, keeps the rest, and leads up again', async () => {
    const before = [await rows('users'), await rows('account_links')]
    await db.execute(sql`INSERT INTO "account_links" ("user_id", "kind", "token_hash", "expires_at") VALUES (1, 'invitation', 'hash-of-an-invitation', now())`)
    await db.execute(sql`INSERT INTO "users_features" ("order", "parent_id", "value") VALUES (1, 1, 'exam'), (2, 1, 'ai')`)

    await run(at, 'down')
    expect([await rows('users'), (await rows('account_links')).map((link) => ({ ...link, delivery: null }))]).toEqual(before)
    expect((await rows('account_links')).some((link) => 'delivery' in link)).toBe(false)
    await run(at, 'up')

    expect([await rows('users'), await rows('account_links')]).toEqual(before)
    expect(await rows('users_features')).toEqual([])
  })
})
