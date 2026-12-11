import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import type { Payload } from 'payload'

/**
 * A real Payload on a database of its own, for tests of what only Postgres
 * shows (locks, interleaved transactions). The database is created on the
 * server `DATABASE_URL` names, under that database's name plus a suffix,
 * Payload pushes the schema into it, and `close` drops it again.
 */
export async function realPayload(suffix: string): Promise<{ close: () => Promise<void>; payload: Payload; url: string }> {
  const base = process.env.DATABASE_URL
  if (!base) throw new Error('A real Payload needs DATABASE_URL')
  const parsed = new URL(base)
  const name = `${parsed.pathname.slice(1)}_${suffix}_${process.pid}`.replace(/[^a-z0-9_]/gi, '_').slice(0, 60)
  const admin = drizzle({ connection: { connectionString: base, max: 1 } })
  await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
  await admin.execute(sql.raw(`CREATE DATABASE "${name}"`))
  parsed.pathname = `/${name}`
  const url = parsed.toString()
  process.env.DATABASE_URL = url
  process.env.DATABASE_PUSH = 'true'
  const { getPayload } = await import('payload')
  const config = (await import('../../../../payload.config')).default
  const payload = await getPayload({ config })
  return {
    close: async () => {
      // Dropping the database ends Payload's connections; their pool expects it.
      ;(payload.db as unknown as { pool?: { on(event: 'error', listener: () => void): void } }).pool?.on('error', () => {})
      await payload.destroy?.()
      await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`))
      await admin.$client.end()
      process.env.DATABASE_URL = base
    },
    payload,
    url,
  }
}
