import 'server-only'

import { headers } from 'next/headers'
import { notFound } from 'next/navigation'

import { isPrivateHost } from './private-hosts'

/**
 * Ends the render or the server action with "not found" unless the request may use the admin area.
 *
 * `proxy.ts` answers such a request first, with the site's own page. This keeps the admin closed if a request gets past
 * it, such as after a change to its matcher.
 */
export async function requirePrivateHost(): Promise<void> {
  if (!isPrivateHost(await headers())) notFound()
}
