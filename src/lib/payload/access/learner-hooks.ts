import type { Access } from 'payload'

import { getActivePayloadUser } from './values'

/**
 * A learner's own memory hooks are private to them: everyone but an admin
 * reaches only their own, expressed as a `Where` on the `learner`
 * relationship. Editors are no exception.
 */
const ownOrAll: Access = ({ req }) => {
  const user = getActivePayloadUser(req.user)

  if (!user) return false
  if (user.role === 'admin') return true

  return { learner: { equals: user.id } }
}

export const canReadLearnerHooks = ownOrAll
export const canUpdateLearnerHooks = ownOrAll
export const canDeleteLearnerHooks = ownOrAll

/** Whose hook it is is not the caller's choice: `forceLearnerOwner` stamps it. */
export const canCreateLearnerHooks: Access = ({ req }) => Boolean(getActivePayloadUser(req.user))
