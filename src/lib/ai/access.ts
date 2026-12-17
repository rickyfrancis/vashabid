import type { Payload } from 'payload'

import { hasFeature } from '@/features/account-features/features'
import type { AiAccount } from './types'

/** Whether an admin has switched AI on for this account (#130). Read anew each time: a request can wait for minutes. */
export async function mayUseAi(payload: Payload, account: AiAccount): Promise<boolean> {
  const user = await payload.findByID({
    collection: 'users',
    depth: 0,
    disableErrors: true,
    id: account.id,
    overrideAccess: true,
    select: { accountStatus: true, features: true },
  })
  return hasFeature(user, 'ai')
}
