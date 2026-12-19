import { decodeJwt } from 'jose'
import { createLocalReq, refreshOperation, type Payload } from 'payload'
import { parseCookies } from 'payload/shared'

import { getActivePayloadUser } from '@/lib/payload/access/values'
import { sessionRules } from './sign-in-rules'

/** Whether a token was issued long enough ago to be renewed; any other text is not. */
export function isDueForRenewal(token: string | undefined, now = Date.now()): boolean {
  if (!token) return false
  try {
    const { iat } = decodeJwt(token)
    return typeof iat === 'number' && now / 1000 - iat >= sessionRules.renewAfterSeconds
  } catch {
    return false
  }
}

/**
 * Renews the session of a signed-in request (#166) with Payload's own refresh operation: the session row in the
 * database ends 30 days from now, and a new token says the same. A token of less than a day, an ended session and a
 * suspended account get nothing.
 */
export class SessionKeeper {
  constructor(private readonly getPayload: () => Promise<Payload>) {}

  async extend(headers: Headers): Promise<{ token: string } | null> {
    const payload = await this.getPayload()
    const token = parseCookies(headers).get(`${payload.config.cookiePrefix}-token`)
    if (!isDueForRenewal(token)) return null

    const { user } = await payload.auth({ headers })
    if (!user || !getActivePayloadUser(user)) return null

    const req = await createLocalReq({ user }, payload)
    const { refreshedToken } = await refreshOperation({ collection: payload.collections.users, req })
    return refreshedToken ? { token: refreshedToken } : null
  }
}
