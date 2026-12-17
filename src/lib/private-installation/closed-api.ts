import { executeAuthStrategies, getPayload, type SanitizedConfig } from 'payload'

import { getActivePayloadUser } from '@/lib/payload/access/values'
import { isUploadedImage } from '@/lib/private-hosts'
import { noIndexHeader } from '@/lib/security-headers'
import { isMembersOnly } from './settings'

/** What the admin area's own sign-in pages ask for, as method and what follows `/api/users/`. */
const SIGNING_IN = new Set(['GET init', 'GET me', 'POST forgot-password', 'POST login', 'POST logout', 'POST reset-password'])

/**
 * On a site for members only, the answer to a visitor's request to the API; null lets a request pass. The API serves
 * the same content as the pages. `path` is what follows `/api`.
 *
 * Uploaded images stay open: the image optimizer fetches them from inside the app, without the visitor's session.
 */
export async function refuseVisitor(
  request: Request,
  path: string[],
  config: Promise<SanitizedConfig> | SanitizedConfig,
): Promise<null | Response> {
  if (!isMembersOnly() || isUploadedImage(request.method, path)) return null
  const [collection, operation, ...rest] = path
  if (collection === 'users' && rest.length === 0 && SIGNING_IN.has(`${request.method} ${operation}`)) return null

  const { user } = await executeAuthStrategies({ headers: request.headers, payload: await getPayload({ config }) })
  return getActivePayloadUser(user) ? null : Response.json({ errors: [{ message: 'Sign in first.' }] }, { status: 401 })
}

/** The answer, with the word to search engines that a site for members only puts on all of them. */
export function unlisted(response: Response): Response {
  if (isMembersOnly()) response.headers.set(noIndexHeader.key, noIndexHeader.value)
  return response
}
