import type { CollectionBeforeValidateHook } from 'payload'

import { getActivePayloadUser } from '../../src/lib/payload/access/values'

/**
 * Forces a new vocabulary entry to belong to whoever makes the request, as
 * `forceProfileOwner` does for learner profiles: `learner` is the key every
 * access policy here reads. Admins may file an entry for someone else.
 */
export const forceVocabularyOwner: CollectionBeforeValidateHook = ({ data, operation, req }) => {
  if (operation !== 'create') return data

  const user = getActivePayloadUser(req.user)

  if (!user) return data
  if (user.role === 'admin' && (data ?? {}).learner) return data

  return { ...(data ?? {}), learner: user.id }
}

/** Stamps when the word was added, unless the server stated it; never moved afterwards. */
export const stampAddedAt: CollectionBeforeValidateHook = ({ data, operation }) => {
  if (operation !== 'create' || (data ?? {}).addedAt) return data

  return { ...(data ?? {}), addedAt: new Date().toISOString() }
}
