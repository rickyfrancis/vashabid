// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { removeForm } from '../../tests/e2e/support/exam-data'

/** The e2e data helper that writes to the database directly (#184): it must know which database, and clean up for real. */
describe('the exam data helper of the browser tests', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it.each(['CI', 'PLAYWRIGHT_TEST_BASE_URL'])('refuses to guess the database in a gate run (%s set), and reads no .env.local', async (gate) => {
    vi.stubEnv('CI', '')
    vi.stubEnv('PLAYWRIGHT_TEST_BASE_URL', '')
    vi.stubEnv(gate, 'x')
    vi.stubEnv('DATABASE_URL', '')
    const read = vi.spyOn(process, 'loadEnvFile').mockImplementation(() => {})
    await expect(removeForm(1)).rejects.toThrow(/DATABASE_URL/)
    expect(read).not.toHaveBeenCalled()
  })

  // A database of its own: the tables of the app's may not be there yet, as in a gate run.
  it.skipIf(!process.env.DATABASE_URL)('says when there was nothing to clean up', async () => {
    const url = new URL(process.env.DATABASE_URL!)
    const name = `${url.pathname.slice(1)}_e2edata_${process.pid}`
    const admin = drizzle({ connection: { connectionString: url.toString(), max: 1 } })
    try {
      await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
      await admin.execute(sql.raw(`CREATE DATABASE "${name}"`))
      url.pathname = `/${name}`
      const own = drizzle({ connection: { connectionString: url.toString(), max: 1 } })
      await own.execute(sql`CREATE TABLE "exam_forms" ("id" integer)`)
      await own.$client.end()
      vi.stubEnv('DATABASE_URL', url.toString())
      await expect(removeForm(-1)).rejects.toThrow(/was not removed/)
    } finally {
      await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
      await admin.$client.end()
    }
    // Dropping a database waits for a checkpoint: up to 14 s beside the other database tests, 0.2 s alone.
  }, 60_000)
})
