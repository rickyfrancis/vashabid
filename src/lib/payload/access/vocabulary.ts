import type { Access, Where } from 'payload'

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

/**
 * A learner removes only their own retired words (#41: the review offers it);
 * any other entry leaves a vocabulary only through an admin.
 */
export const canDeleteVocabulary: Access = ({ req }) => {
  const user = getActivePayloadUser(req.user)

  if (!user) return false
  if (user.role === 'admin') return true

  const ownRetired: Where = { and: [{ learner: { equals: user.id } }, { retired: { equals: true } }] }
  return ownRetired
}
