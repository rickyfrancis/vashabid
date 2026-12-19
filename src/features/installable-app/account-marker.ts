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
