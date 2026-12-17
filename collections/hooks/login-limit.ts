import { APIError, type CollectionAfterOperationHook, type CollectionBeforeOperationHook } from 'payload'

import { LOGIN_RATE_LIMIT, LOGIN_RATE_LIMIT_WINDOW_MS } from '../../src/features/auth/constants'
import { resolveClientKey, SlidingWindowRateLimiter } from '../../src/lib/rate-limit'

const limiter = new SlidingWindowRateLimiter({ limit: LOGIN_RATE_LIMIT, windowMs: LOGIN_RATE_LIMIT_WINDOW_MS })

/**
 * Takes a place before the password is checked, so that attempts sent at once can't get past the limit.
 * `forgetSuccessfulLogin` gives it back.
 */
export const limitFailedLogins: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  if (operation !== 'login') return args

  const { allowed, retryAfterMs } = limiter.consume(resolveClientKey(req.headers))
  if (!allowed) {
    throw new APIError(
      'Too many sign-in attempts. Please try again later.',
      429,
      { retryAfterSeconds: Math.ceil(retryAfterMs / 1000) },
      true,
    )
  }
  return args
}

/** Runs only after a login that succeeded: every refusal of Payload and of `rejectSuspendedLogin` is thrown before. */
export const forgetSuccessfulLogin: CollectionAfterOperationHook = ({ operation, req, result }) => {
  if (operation === 'login') limiter.giveBack(resolveClientKey(req.headers))
  return result
}
