import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload, PayloadRequest } from 'payload'

/** What runs SQL: Payload's Drizzle database or one of its transactions. */
export interface SqlExecutor {
  execute(query: SQL): Promise<{ rows: Record<string, unknown>[] }>
}

/** A conflict as its row holds it once locked. */
export interface LockedConflict {
  incomingFingerprint: string
  status: string
}

/**
 * Locks an import conflict's row for the rest of the transaction and reads
 * it as it is now. A second request on the same conflict waits here until
 * the first commits and then sees what the first left: a conflict already
 * taken or kept, or newer incoming values an import wrote meanwhile. So two
 * editors cannot both resolve one conflict, and an action never applies
 * values other than the ones checked. Undefined for no such conflict.
 */
export async function lockImportConflict(db: SqlExecutor, id: number): Promise<LockedConflict | undefined> {
  const { rows } = await db.execute(sql`
    SELECT "status", "incoming_fingerprint" FROM "import_conflicts" WHERE "id" = ${id} FOR UPDATE
  `)
  const row = rows[0]
  if (!row) return undefined
  return { incomingFingerprint: String(row.incoming_fingerprint), status: String(row.status) }
}

interface DrizzleAdapter {
  drizzle?: SqlExecutor
  sessions?: Record<number | string, { db?: SqlExecutor } | undefined>
}

/**
 * The SQL executor of the request's transaction (as Payload's own writes in
 * that request use it), else null: a database without SQL, as the in-memory
 * Payload of the tests, has no row to lock.
 */
export async function transactionOf(
  payload: Payload,
  req: Partial<PayloadRequest> | undefined,
): Promise<SqlExecutor | null> {
  const adapter = payload.db as unknown as DrizzleAdapter | undefined
  if (!adapter?.drizzle) return null
  const transactionID = req?.transactionID ? await req.transactionID : undefined
  if (transactionID === undefined) {
    throw new Error('An import conflict action runs in a transaction: its lock would not hold without one.')
  }
  const session = adapter.sessions?.[transactionID]?.db
  if (!session) throw new Error('The transaction of this import conflict action is gone.')
  return session
}
