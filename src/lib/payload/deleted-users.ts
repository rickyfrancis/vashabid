import { sql } from '@payloadcms/db-postgres/drizzle'
import {
  commitTransaction,
  initTransaction,
  killTransaction,
  type BaseDatabaseAdapter,
  type DatabaseAdapterObj,
  type PayloadRequest,
} from 'payload'

import { transactionOf } from '@/lib/worter-import/conflict-lock'
import { withoutOldDecisions } from './old-decisions'
import { withoutOldCredentials } from './old-credentials'

/**
 * Locks a user's row for the rest of the request's transaction; false when
 * there is none (any more). A deletion in progress is waited for.
 *
 * `to delete` also makes whoever adds a row that names the user wait, and
 * then fail on the foreign key. `to update` is the lock an update takes anyway.
 */
export async function lockUser(req: PayloadRequest, id: number | string, to: 'delete' | 'update'): Promise<boolean> {
  const database = await transactionOf(req.payload, req)
  if (!database) return true
  const { rows } = await database.execute(
    sql`SELECT "id" FROM "users" WHERE "id" = ${id} ${to === 'delete' ? sql`FOR UPDATE` : sql`FOR NO KEY UPDATE`}`,
  )
  return rows.length > 0
}

/**
 * Keeps a deleted user deleted. Payload writes a user's sessions with an
 * insert that updates on conflict, from a copy read before: a login or logout
 * that overlaps the deletion would insert the account again, with its email
 * and password hash. Here an update of a user locks the row first, and writes
 * nothing when it is gone, nor credentials from before a password reset
 * (`withoutOldCredentials`), nor an address, role, status, feature, exam or
 * start page it is not there to change (`withoutOldDecisions`).
 */
export function keepDeletedUsersDeleted<T extends BaseDatabaseAdapter>(adapter: DatabaseAdapterObj<T>): DatabaseAdapterObj<T> {
  return {
    ...adapter,
    init(args) {
      const database = adapter.init(args)
      const updateOne = database.updateOne
      database.updateOne = async (update) => {
        if (update.collection !== 'users' || update.id === undefined) return updateOne.call(database, update)

        // The caller's transaction, or one of its own: the lock has to hold until the write.
        const req = (update.req?.transactionID ? update.req : { ...update.req, payload: args.payload }) as PayloadRequest
        const startedHere = await initTransaction(req)
        try {
          let updated = null
          if (await lockUser(req, update.id, 'update')) {
            const data = await withoutOldDecisions(req, update.id, await withoutOldCredentials(req, update.id, update.data))
            updated = await updateOne.call(database, { ...update, data, req })
          }
          if (startedHere) await commitTransaction(req)
          return updated
        } catch (error) {
          if (startedHere) await killTransaction(req)
          throw error
        }
      }
      return database
    },
  }
}
