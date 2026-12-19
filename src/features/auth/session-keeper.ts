import { decodeJwt, jwtVerify } from 'jose'
import { commitTransaction, createLocalReq, initTransaction, killTransaction, refreshOperation, type Payload } from 'payload'
import { parseCookies } from 'payload/shared'

import { getActivePayloadUser } from '@/lib/payload/access/values'
import { lockUser } from '@/lib/payload/deleted-users'
import { sessionRules } from './sign-in-rules'

/**
 * Whether a token looks old enough to be renewed: only whether the page asks, so read without its signature. The
 * renewal itself decides on the verified token and its session (`SessionKeeper`).
 */
export function isDueForRenewal(token: string | undefined, now = Date.now()): boolean {
  if (!token) return false
  try {
    const { iat } = decodeJwt(token)
    return typeof iat === 'number' && now / 1000 - iat >= sessionRules.renewAfterSeconds
  } catch {
    return false
  }
}

/** The claims of a token Payload signed, or null for any other text. */
async function verified(token: string | undefined, secret: string) {
  if (!token) return null
  try {
    const { payload: claims } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ['HS256'] })
    return typeof claims.iat === 'number' && typeof claims.sid === 'string' ? { iat: claims.iat, sid: claims.sid } : null
  } catch {
    return null
  }
}

export interface StoredSession {
  createdAt?: Date | string | null
  expiresAt: Date | string
  id: string
}

/**
 * Whether a session may be renewed now (#166): only while the renewed session still ends within 90 days of signing in,
 * so that it ends then, whatever renews it. The last renewal is on day 60.
 */
export function mayRenewSession(session: Pick<StoredSession, 'createdAt'>, now = Date.now()): boolean {
  const signedIn = session.createdAt ? new Date(session.createdAt).getTime() : Number.NaN
  return now - signedIn + sessionRules.lastsSeconds * 1000 <= sessionRules.signInAgainAfterSeconds * 1000
}

/** Whether a session was last renewed (or begun) a day ago or more: renewed at most once a day. */
function isDayOld(session: StoredSession, now: number): boolean {
  const lastRenewed = new Date(session.expiresAt).getTime() - sessionRules.lastsSeconds * 1000
  return now - lastRenewed >= sessionRules.renewAfterSeconds * 1000
}

/**
 * Renews the session of a signed-in request (#166) with Payload's own refresh operation: the session row in the
 * database ends 30 days from now, and a new token says the same. Only the session cookie counts, verified with the
 * site's secret; it is renewed when it is a day old or more, once a day, and only while it still ends within 90 days of
 * signing in (`mayRenewSession`). The user's row is locked before its sessions are read, so that a sign-out meanwhile waits and is not undone. A token of less
 * than a day, an ended session and a suspended account get nothing.
 */
export class SessionKeeper {
  constructor(private readonly getPayload: () => Promise<Payload>) {}

  async extend(headers: Headers): Promise<{ token: string } | null> {
    const payload = await this.getPayload()
    const claims = await verified(parseCookies(headers).get(`${payload.config.cookiePrefix}-token`), payload.secret)
    const now = Date.now()
    if (!claims || now / 1000 - claims.iat < sessionRules.renewAfterSeconds) return null

    // Not an `Authorization` header: it would name another token than the one just verified.
    const cookieOnly = new Headers(headers)
    cookieOnly.delete('authorization')
    const { user } = await payload.auth({ headers: cookieOnly })
    if (!user || !getActivePayloadUser(user) || (user as { _sid?: unknown })._sid !== claims.sid) return null

    const req = await createLocalReq({ user }, payload)
    await initTransaction(req)
    try {
      const row = (await lockUser(req, user.id, 'update'))
        ? await payload.db.findOne<{ id: number; sessions?: StoredSession[] | null }>({ collection: 'users', req, where: { id: { equals: user.id } } })
        : null
      const session = row?.sessions?.find(({ id }) => id === claims.sid)
      if (!session || !isDayOld(session, now) || !mayRenewSession(session, now)) {
        await killTransaction(req)
        return null
      }
      const { refreshedToken } = await refreshOperation({ collection: payload.collections.users, req })
      await commitTransaction(req)
      return refreshedToken ? { token: refreshedToken } : null
    } catch (error) {
      await killTransaction(req)
      throw error
    }
  }
}
