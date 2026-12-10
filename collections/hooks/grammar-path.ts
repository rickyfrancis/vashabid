import type { CollectionBeforeValidateHook } from 'payload'

import { getActivePayloadUser } from '../../src/lib/payload/access/values'

/**
 * Forces a new exercise result or done mark to belong to whoever makes the
 * request, as `forceVocabularyOwner` does for the vocabulary. Admins may file
 * one for someone else.
 */
export const forceLearnerOwner: CollectionBeforeValidateHook = ({ data, operation, req }) => {
  if (operation !== 'create') return data

  const user = getActivePayloadUser(req.user)

  if (!user) return data
  if (user.role === 'admin' && (data ?? {}).learner) return data

  return { ...(data ?? {}), learner: user.id }
}
