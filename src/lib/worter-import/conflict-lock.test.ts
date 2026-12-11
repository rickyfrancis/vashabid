// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { lockImportConflict } from './conflict-lock'

/**
 * Two requests resolving the same conflict, interleaved on a real Postgres:
 * the row lock is what makes the second one see the first one's outcome.
 * Runs where a database is configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL
const schema = `conflict_lock_${process.pid}_${Date.now()}`

type Db = ReturnType<typeof drizzle>
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

function deferred<T = void>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => (resolve = done))
  return { promise, resolve }
}

describe.skipIf(!url)('locking an import conflict (real Postgres)', () => {
  let db: Db

  beforeAll(async () => {
    db = drizzle({ connection: { connectionString: url!, max: 4, options: `-c search_path=${schema}` } })
    await db.execute(sql.raw(`CREATE SCHEMA "${schema}"`))
    await db.execute(
      sql.raw(`CREATE TABLE "${schema}".import_conflicts (id integer PRIMARY KEY, status text NOT NULL, incoming_fingerprint text NOT NULL)`),
    )
  })

  afterAll(async () => {
    await db?.execute(sql.raw(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`))
    await db?.$client.end()
  })

  async function conflict(id: number, status = 'open', fingerprint = 'f1') {
    await db.execute(sql`INSERT INTO import_conflicts VALUES (${id}, ${status}, ${fingerprint})`)
  }

  /**
   * The first request locks the conflict and, while it holds it, the second
   * asks for it; the first then changes it and commits. What the second gets.
   */
  async function interleaved(id: number, change: (tx: Tx) => Promise<unknown>) {
    const firstLocked = deferred()
    const secondAsked = deferred()
    let secondGot: unknown = 'not yet'

    const first = db.transaction(async (tx) => {
      await lockImportConflict(tx, id)
      firstLocked.resolve()
      await secondAsked.promise
      // Give the second request time to reach the database and wait there.
      await new Promise((done) => setTimeout(done, 200))
      expect(secondGot).toBe('not yet')
      await change(tx)
    })
    await firstLocked.promise
    const second = db.transaction(async (tx) => {
      const asking = lockImportConflict(tx, id)
      secondAsked.resolve()
      secondGot = await asking
      return secondGot
    })
    await first
    return second
  }

  test('reads the conflict as it is', async () => {
    await conflict(1, 'open', 'abc')
    await expect(db.transaction((tx) => lockImportConflict(tx, 1))).resolves.toEqual({
      incomingFingerprint: 'abc',
      status: 'open',
    })
    await expect(db.transaction((tx) => lockImportConflict(tx, 999))).resolves.toBeUndefined()
  })

  test('a second action waits for the first and sees it closed', async () => {
    await conflict(2)
    const second = await interleaved(2, (tx) => tx.execute(sql`UPDATE import_conflicts SET status = 'taken' WHERE id = 2`))

    expect(second).toEqual({ incomingFingerprint: 'f1', status: 'taken' })
  })

  test('an action waiting behind an import sees the newer incoming values', async () => {
    await conflict(3)
    const second = await interleaved(3, (tx) =>
      tx.execute(sql`UPDATE import_conflicts SET incoming_fingerprint = 'f2' WHERE id = 3`),
    )

    expect(second).toEqual({ incomingFingerprint: 'f2', status: 'open' })
  })
})
