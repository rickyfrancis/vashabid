// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * A first deploy runs every migration on an empty database with the
 * collections of today. Some earlier migrations read documents through
 * Payload, which must not ask for a column a later one adds. Runs where a
 * database server is configured.
 */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('every migration on a fresh database (real Postgres)', () => {
  let close: () => Promise<void>
  let payload: Payload

  beforeAll(async () => {
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_fresh_${process.pid}`
    const admin = drizzle({ connection: { connectionString: url!, max: 1 } })
    await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
    await admin.execute(sql.raw(`CREATE DATABASE "${name}"`))
    parsed.pathname = `/${name}`
    process.env.DATABASE_URL = parsed.toString()
    process.env.DATABASE_PUSH = 'false'
    const { getPayload } = await import('payload')
    payload = await getPayload({ config: (await import('../../../payload.config')).default })
    close = async () => {
      // Dropping the database ends Payload's connections; their pool expects it.
      ;(payload.db as unknown as { pool?: { on(event: 'error', listener: () => void): void } }).pool?.on('error', () => {})
      await payload.destroy?.()
      await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`))
      await admin.$client.end()
      process.env.DATABASE_URL = url
    }
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('runs them all', async () => {
    // A failing migration ends the process, as `payload migrate` does; say which one instead.
    const failed: string[] = []
    const exit = process.exit
    process.exit = ((code?: number) => {
      failed.push(`exit ${code}`)
      throw new Error('a migration failed')
    }) as never
    try {
      await (payload.db as unknown as { migrate(args: { migrations: unknown }): Promise<void> }).migrate({ migrations })
    } finally {
      process.exit = exit
    }
    expect(failed).toEqual([])
    const { totalDocs } = await payload.count({ collection: 'payload-migrations' })
    expect(totalDocs).toBe(migrations.length)
  }, 240_000)
})
