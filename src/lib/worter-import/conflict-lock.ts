import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import {
  commitTransaction,
  createLocalReq,
  initTransaction,
  killTransaction,
  type Payload,
  type PayloadRequest,
} from 'payload'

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
 * Payload of the tests, has nothing to lock.
 */
export async function transactionOf(
  payload: Payload,
  req: Partial<PayloadRequest> | undefined,
): Promise<SqlExecutor | null> {
  const session = await sessionOf(payload, req)
  if (session === undefined) {
    throw new Error('An import conflict action runs in a transaction: its lock would not hold without one.')
  }
  return session
}

/** The request's transaction; null without SQL; undefined when the request has no transaction. */
async function sessionOf(
  payload: Payload,
  req: Partial<PayloadRequest> | undefined,
): Promise<SqlExecutor | null | undefined> {
  const adapter = payload.db as unknown as DrizzleAdapter | undefined
  if (!adapter?.drizzle) return null
  const transactionID = req?.transactionID ? await req.transactionID : undefined
  if (transactionID === undefined) return undefined
  const session = adapter.sessions?.[transactionID]?.db
  if (!session) throw new Error('The transaction of this request is gone.')
  return session
}

/**
 * The lock of one imported document (or imported global): `<collection>:<id>`,
 * or the global's slug. Everything that decides on a document's import state
 * takes it in its transaction before it reads what it decides on: the import
 * (`withDocumentLock`), the conflict actions and every save of the document
 * (the edited-flag hook). So none of them decides on a copy another is about
 * to change. Held until the transaction ends; taking it again in the same
 * transaction does not wait.
 */
export function documentLockKey(target: string, id?: number | string): string {
  return id === undefined ? target : `${target}:${id}`
}

export async function lockDocument(db: SqlExecutor, key: string): Promise<void> {
  await db.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`)
}

/**
 * Takes the document's lock in the request's transaction, when there is one
 * on a SQL database. Payload runs every save in a transaction, so a save of
 * an imported document always gets here; without SQL (the in-memory Payload
 * of the tests) there is nothing to lock. True when locked.
 */
export async function lockDocumentInRequest(
  payload: Payload,
  req: Partial<PayloadRequest> | undefined,
  key: string,
): Promise<boolean> {
  const session = await sessionOf(payload, req)
  if (!session) return false
  await lockDocument(session, key)
  return true
}

/**
 * Runs `work` in a transaction of its own that holds the document's lock:
 * every Local API call in it must pass the request it gets, or it would run
 * outside the transaction and wait for the lock its own caller holds. Without
 * SQL there is no transaction and no request.
 */
export async function withDocumentLock<T>(
  payload: Payload,
  key: string,
  work: (req: PayloadRequest | undefined) => Promise<T>,
): Promise<T> {
  const adapter = payload.db as unknown as DrizzleAdapter | undefined
  if (!adapter?.drizzle) return work(undefined)
  const req = (await createLocalReq({}, payload)) as PayloadRequest
  const startedHere = await initTransaction(req)
  try {
    await lockDocument((await transactionOf(payload, req))!, key)
    const result = await work(req)
    if (startedHere) await commitTransaction(req)
    return result
  } catch (error) {
    if (startedHere) await killTransaction(req)
    throw error
  }
}
