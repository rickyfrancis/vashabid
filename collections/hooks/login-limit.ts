import {
  APIError,
  type CollectionAfterOperationHook,
  type CollectionBeforeOperationHook,
  type PayloadRequest,
} from 'payload'

import { LOGIN_RATE_LIMIT, LOGIN_RATE_LIMIT_WINDOW_MS } from '../../src/features/auth/constants'
import { oncePerProcess, positiveIntFromEnv, resolveClientKey, SlidingWindowRateLimiter } from '../../src/lib/rate-limit'

/** Who signs in; null for a call of our own code that passes no request on, such as a script's. */
function visitorOf(req: PayloadRequest): null | string {
  const withoutRequest = req.payloadAPI === 'local' && [...req.headers.keys()].length === 0
  return withoutRequest ? null : resolveClientKey(req.headers)
}

/**
 * Limits how many sign-ins one visitor may fail, over all accounts. Every password check is Payload's login operation
 * (the sign-in page, the admin area, the API, the deletion of an account), so hooks on the collection see them all.
 *
 * Exported as a factory so that tests can set the time.
 */
export function createLoginLimit(now?: () => number) {
  const limiter = new SlidingWindowRateLimiter(
    {
      limit: positiveIntFromEnv(process.env.LOGIN_RATE_LIMIT, LOGIN_RATE_LIMIT),
      windowMs: positiveIntFromEnv(process.env.LOGIN_RATE_LIMIT_WINDOW_MS, LOGIN_RATE_LIMIT_WINDOW_MS),
    },
    now,
  )
  /** The place each login under way took, by its arguments: one request can carry several logins. */
  const places = new WeakMap<object, number>()

  /**
   * Takes a place before the password is checked, so that attempts sent at once can't get past the limit.
   * `forgetSuccessfulLogin` gives it back.
   */
  const limitFailedLogins: CollectionBeforeOperationHook = ({ args, operation, req }) => {
    const visitor = operation === 'login' ? visitorOf(req) : null
    if (!visitor) return args

    const { allowed, place, retryAfterMs } = limiter.consume(visitor)
    if (!allowed) {
      throw new APIError(
        'Too many sign-in attempts. Please try again later.',
        429,
        { retryAfterSeconds: Math.ceil(retryAfterMs / 1000) },
        true,
      )
    }
    if (place !== undefined) places.set(args, place)
    return args
  }

  /** Runs only after a login that succeeded: every refusal, also of a suspended account, is thrown before. */
  const forgetSuccessfulLogin: CollectionAfterOperationHook = ({ args, operation, req, result }) => {
    const visitor = operation === 'login' ? visitorOf(req) : null
    const place = places.get(args)
    if (visitor && place !== undefined) limiter.giveBack(visitor, place)
    return result
  }

  return { forgetSuccessfulLogin, limitFailedLogins }
}

export const { forgetSuccessfulLogin, limitFailedLogins } = oncePerProcess('failed-sign-ins', () => createLoginLimit())
