import { pbkdf2, randomBytes } from 'node:crypto'
import { promisify } from 'node:util'

import type { Payload } from 'payload'

/**
 * The work of checking a password, as Payload does it for a new hash, for nothing (#166): where Payload refuses a sign-in
 * before it checks a password, so that the time of the answer does not tell whether an address has an account.
 */
export async function hashForNothing(payload: Pick<Payload, 'config'>, password: string): Promise<void> {
  await promisify(pbkdf2)(password, randomBytes(32), payload.config.auth.passwordHashIterations, 32, 'sha256')
}
