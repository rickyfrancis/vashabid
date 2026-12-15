import { commitTransaction, createLocalReq, initTransaction, killTransaction, type Payload, type PayloadRequest } from 'payload'

import { LAST_ADMIN_ERROR } from '../../../collections/hooks/users'
import { getPayloadClient } from '@/lib/payload'
import { lockUser } from '@/lib/payload/deleted-users'
import { ownData } from './own-data'

export type DeleteAccountResult = { kind: 'deleted' | 'last-admin' | 'locked' | 'wrong-password' }

export class AccountService {
  constructor(private readonly getPayload = getPayloadClient) {}

  /**
   * Deletes the signed-in user's own account after checking their password.
   *
   * The password goes through Payload's own login, so a wrong one counts
   * toward the lock. Login and deletion share one transaction: the session a
   * login starts is gone with the account, or rolled back with a deletion
   * that fails.
   */
  async deleteOwnAccount(account: { email: string; id: number | string }, password: string): Promise<DeleteAccountResult> {
    // Payload answers an empty password with a validation error.
    if (password.trim() === '') return { kind: 'wrong-password' }

    const payload = await this.getPayload()
    const req = await createLocalReq({}, payload)

    await initTransaction(req)
    try {
      const refused = await this.refusedLogin(payload, req, { email: account.email, password })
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

  /** The signed-in user's own data, as the text of one JSON file in parts. */
  async *ownData(user: Parameters<typeof ownData>[1]): AsyncGenerator<string> {
    yield* ownData(await this.getPayload(), user)
  }

  /** Logs in with the credentials; why not, if Payload refuses them. */
  private async refusedLogin(
    payload: Payload,
    req: PayloadRequest,
    data: { email: string; password: string },
  ): Promise<'locked' | 'wrong-password' | null> {
    try {
      await payload.login({ collection: 'users', data, req })
      return null
    } catch (error) {
      // By name: an error loses its prototype across module boundaries, and Payload sets the names explicitly.
      const { name } = error as Error
      if (name === 'LockedAuth') return 'locked'
      if (name === 'AuthenticationError') return 'wrong-password'
      throw error
    }
  }
}
