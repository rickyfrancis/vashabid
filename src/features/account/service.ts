import { commitTransaction, createLocalReq, initTransaction, killTransaction, type Payload, type PayloadRequest } from 'payload'

import { LAST_ADMIN_ERROR } from '../../../collections/hooks/users'
import { getPayloadClient } from '@/lib/payload'
import { lockUser } from '@/lib/payload/deleted-users'
import { oncePerProcess } from '@/lib/rate-limit'
import { ownData } from './own-data'

export type DeleteAccountResult = { kind: 'deleted' | 'last-admin' | 'locked' | 'rate-limited' | 'wrong-password' }

/**
 * Lets one task run at a time. While a deletion holds its transaction, Payload
 * counts a wrong password on a second database connection: as many deletions
 * at once as the pool has connections would wait for each other forever, and
 * every page with them.
 */
export class Turns {
  private last: Promise<unknown> = Promise.resolve()

  take<T>(task: () => Promise<T>): Promise<T> {
    const turn = this.last.then(task)
    this.last = turn.catch(() => {})
    return turn
  }
}

const sharedTurns = oncePerProcess('account-deletions', () => new Turns())

export class AccountService {
  constructor(
    private readonly getPayload = getPayloadClient,
    /** Shared by the process, as its database pool is. */
    private readonly turns = sharedTurns,
  ) {}

  /**
   * Deletes the signed-in user's own account after checking their password.
   *
   * The password goes through Payload's own login, so a wrong one counts
   * toward the lock. Login and deletion share one transaction: the session a
   * login starts is gone with the account, or rolled back with a deletion
   * that fails. The headers of the request say who asks, for the limit of
   * failed sign-ins.
   */
  async deleteOwnAccount(
    account: { email: string; id: number | string },
    password: string,
    headers?: Headers,
  ): Promise<DeleteAccountResult> {
    // Payload answers an empty password with a validation error.
    if (password.trim() === '') return { kind: 'wrong-password' }

    return this.turns.take(() => this.logInAndDelete(account, password, headers))
  }

  private async logInAndDelete(
    account: { email: string; id: number | string },
    password: string,
    headers?: Headers,
  ): Promise<DeleteAccountResult> {
    const payload = await this.getPayload()
    const req = await createLocalReq({ req: { headers } }, payload)

    await initTransaction(req)
    try {
      const refused = await this.refusedLogin(payload, req, account, password)
      if (refused) {
        await killTransaction(req)
        return { kind: refused }
      }
      // Gone already: a second request of the same learner was faster.
      if (await lockUser(req, account.id, 'delete')) {
        await payload.delete({ collection: 'users', id: account.id, overrideAccess: true, req })
      }
      await commitTransaction(req)
    } catch (error) {
      await killTransaction(req)
      if ((error as Error).name === LAST_ADMIN_ERROR) return { kind: 'last-admin' }
      throw error
    }

    return { kind: 'deleted' }
  }

  /**
   * The signed-in user's own data, as the text of one JSON file in parts. A test "Leben in Deutschland" whose time is
   * over is handed in first, so that it is in the file with its result (#152).
   */
  async *ownData(user: Parameters<typeof ownData>[1]): AsyncGenerator<string> {
    const payload = await this.getPayload()
    const { lidServiceFor } = await import('@/features/exam-area/lid/service')
    await lidServiceFor(user, async () => payload).handInOverdue(new Date())
    yield* ownData(payload, user)
  }

  /**
   * Logs in to the account; why not, if that fails. Payload logs in by address,
   * and this one may have become somebody else's since the deletion was asked
   * for: their password says nothing about this account.
   */
  private async refusedLogin(
    payload: Payload,
    req: PayloadRequest,
    { email, id }: { email: string; id: number | string },
    password: string,
  ): Promise<'locked' | 'rate-limited' | 'wrong-password' | null> {
    try {
      const { user } = await payload.login({ collection: 'users', data: { email, password }, req })
      return user && String(user.id) === String(id) ? null : 'wrong-password'
    } catch (error) {
      // By name: an error loses its prototype across module boundaries, and Payload sets the names explicitly.
      const { name, status } = error as Error & { status?: number }
      if (status === 429) return 'rate-limited'
      if (name === 'LockedAuth') return 'locked'
      if (name === 'AuthenticationError') return 'wrong-password'
      throw error
    }
  }
}
