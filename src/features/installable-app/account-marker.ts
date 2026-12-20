import { decodeJwt } from 'jose'
import 'server-only'

import { createHmac } from 'node:crypto'

import { NO_ACCOUNT_MARKER } from './marker'

/** What the pages say when nobody is signed in: the service worker keeps no page for it. */
export const NO_ACCOUNT = NO_ACCOUNT_MARKER

/**
 * Names the account the page was shown to, for the service worker and the outbox of this browser (#169). It is one-way
 * (an HMAC of the account with the site's secret): it says "the same account as before" and nothing else.
 */
export function accountMarker(account: null | number | string): string {
  if (account === null) return NO_ACCOUNT
  const secret = process.env.PAYLOAD_SECRET
  if (!secret) throw new Error('PAYLOAD_SECRET is not set.')
  return createHmac('sha256', secret).update(`account-marker:${account}`).digest('hex').slice(0, 24)
}

/**
 * When the session of this token ends, in milliseconds, or 0. A renewed token ends 30 days on, and none later than 90
 * days after signing in (`mayRenewSession`). The token is not verified here: the session already was.
 */
export function sessionEndsAt(token: string | undefined): number {
  if (!token) return 0
  try {
    const { exp } = decodeJwt(token)
    return typeof exp === 'number' ? exp * 1000 : 0
  } catch {
    return 0
  }
}
