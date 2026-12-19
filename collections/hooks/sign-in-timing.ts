import type { CollectionBeforeOperationHook } from 'payload'

import { hashForNothing } from '../../src/features/auth/hash-for-nothing'

/**
 * Makes every refused sign-in cost the work of a password check (#166), on every way in (the sign-in page, the admin
 * area, the API). Payload checks a password only for an account it may sign in: an address without an account, a
 * locked account, an account without a password and a blank password are refused before any hash, faster, and the time
 * of the answer would tell whether the address has an account. For those the hook does the work first, for nothing,
 * and leaves the refusal to Payload.
 */
export const hashWherePayloadWillNot: CollectionBeforeOperationHook = async ({ args, collection, operation, req }) => {
  if (operation !== 'login') return args
  const { email, password } = (args.data ?? {}) as { email?: unknown; password?: unknown }
  const given = typeof password === 'string' ? password : ''
  const address = typeof email === 'string' ? email.toLowerCase().trim() : ''

  const account = address
    ? await req.payload.db.findOne<{ hash?: null | string; id: number; lockUntil?: null | string }>({
        collection: collection.slug,
        req,
        where: { email: { equals: address } },
      })
    : null
  const isLocked = Boolean(account?.lockUntil && new Date(account.lockUntil).getTime() > Date.now())
  if (given.trim() === '' || !account?.hash || isLocked) await hashForNothing(req.payload, given)
  return args
}
