import { Forbidden, type CollectionBeforeOperationHook } from 'payload'

import { mayRenewSession, type StoredSession } from '../../src/features/auth/session-keeper'

/**
 * Keeps Payload's own refresh (`POST /api/users/refresh-token`, the admin area's) to the end of a session (#166): it is
 * refused once the renewed session would go on past 90 days after signing in, or when the session has ended.
 */
export const keepSessionEnd: CollectionBeforeOperationHook = async ({ args, collection, operation, req }) => {
  if (operation !== 'refresh') return args
  const user = req.user as { _sid?: unknown; id?: number | string } | null
  const row = user?.id === undefined
    ? null
    : await req.payload.db.findOne<{ id: number; sessions?: StoredSession[] | null }>({ collection: collection.slug, req, where: { id: { equals: user.id } } })
  const session = row?.sessions?.find(({ id }) => id === user?._sid)
  if (!session || !mayRenewSession(session)) throw new Forbidden(req.t)
  return args
}
