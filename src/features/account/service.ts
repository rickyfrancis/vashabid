import { commitTransaction, createLocalReq, initTransaction, killTransaction } from 'payload'

import { getPayloadClient } from '@/lib/payload'

export type DeleteAccountResult = { kind: 'deleted' }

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
    const payload = await this.getPayload()
    const req = await createLocalReq({}, payload)

    await initTransaction(req)
    try {
      await payload.login({ collection: 'users', data: { email: account.email, password }, req })
      await payload.delete({ collection: 'users', id: account.id, overrideAccess: true, req })
      await commitTransaction(req)
    } catch (error) {
      await killTransaction(req)
      throw error
    }

    return { kind: 'deleted' }
  }
}
