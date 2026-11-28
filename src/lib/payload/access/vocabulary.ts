import type { Access } from 'payload'

import { getActivePayloadUser } from './values'

/**
 * A vocabulary is the learner's own data: everyone but an admin reaches only
 * their own entries, expressed as a `Where` on the `learner` relationship.
 */
const ownOrAll: Access = ({ req }) => {
  const user = getActivePayloadUser(req.user)

  if (!user) return false
  if (user.role === 'admin') return true

  return { learner: { equals: user.id } }
}

export const canReadVocabulary = ownOrAll
export const canUpdateVocabulary = ownOrAll

/** Who owns the entry is not the caller's choice: `forceVocabularyOwner` stamps it. */
export const canCreateVocabulary: Access = ({ req }) => Boolean(getActivePayloadUser(req.user))

/** Words leave a vocabulary only through an admin for now (#41 offers learners a removal). */
export const canDeleteVocabulary: Access = ({ req }) =>
  getActivePayloadUser(req.user)?.role === 'admin'
