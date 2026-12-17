import { APIError, executeAuthStrategies, formatErrors, getPayload, type SanitizedConfig } from 'payload'

import { getActivePayloadUser } from '@/lib/payload/access/values'
import { isUploadedImage } from '@/lib/private-hosts'
import { oncePerProcess, positiveIntFromEnv, resolveClientKey, SlidingWindowRateLimiter } from '@/lib/rate-limit'

import { API_RATE_LIMIT, API_RATE_LIMIT_WINDOW_MS } from './limits'

const createApiRateLimiter = () =>
  new SlidingWindowRateLimiter({
    limit: positiveIntFromEnv(process.env.API_RATE_LIMIT, API_RATE_LIMIT),
    windowMs: positiveIntFromEnv(process.env.API_RATE_LIMIT_WINDOW_MS, API_RATE_LIMIT_WINDOW_MS),
  })

/**
 * Counts the API requests of every client, and answers the ones above the limit with a 429; null lets a request pass.
 *
 * Two kinds are not counted: those of signed-in editors and admins, because the admin sends many, and those for
 * uploaded images, because a page shows many and the image optimizer fetches them from inside the app.
 */
export function createRequestLimit(
  config: Promise<SanitizedConfig> | SanitizedConfig,
  limiter: Pick<SlidingWindowRateLimiter, 'consume'> = oncePerProcess('api-requests', createApiRateLimiter),
) {
  /** `path` is what follows `/api`. */
  return async function refuseAboveLimit(request: Request, path: string[]): Promise<null | Response> {
    if (isUploadedImage(request.method, path) || (await isEditorial(request.headers, config))) return null

    const { allowed, retryAfterMs } = limiter.consume(resolveClientKey(request.headers))
    return allowed ? null : tooManyRequests(Math.ceil(retryAfterMs / 1000))
  }
}

/** Whether a signed-in editor or admin sends the request. Costs a query only when it carries a valid session. */
async function isEditorial(headers: Headers, config: Promise<SanitizedConfig> | SanitizedConfig) {
  try {
    const { user } = await executeAuthStrategies({ headers, payload: await getPayload({ config }) })
    const role = getActivePayloadUser(user)?.role
    return role === 'admin' || role === 'editor'
  } catch {
    // Payload did not start. Its own handler says so.
    return false
  }
}

/** The sign-up limit's answer, and the same wait as a header. */
function tooManyRequests(retryAfterSeconds: number) {
  const error = new APIError('Too many requests. Please try again later.', 429, { retryAfterSeconds })
  return Response.json(formatErrors(error), { headers: { 'Retry-After': String(retryAfterSeconds) }, status: 429 })
}
