import type { Access } from 'payload'

import { getActivePayloadUser } from './values'

/**
 * Exercise results and done marks are the learner's own data, like the
 * vocabulary: everyone but an admin reaches only their own, expressed as a
 * `Where` on the `learner` relationship.
 */
const ownOrAll: Access = ({ req }) => {
  const user = getActivePayloadUser(req.user)

  if (!user) return false
  if (user.role === 'admin') return true

  return { learner: { equals: user.id } }
}

/** Who owns a result or a mark is not the caller's choice: `forceLearnerOwner` stamps it. */
const signedIn: Access = ({ req }) => Boolean(getActivePayloadUser(req.user))

const adminOnly: Access = ({ req }) => getActivePayloadUser(req.user)?.role === 'admin'

export const canReadGrammarProgress = ownOrAll
export const canUpdateGrammarProgress = ownOrAll
export const canCreateGrammarProgress = signedIn
/** A retry replaces the latest result and "not done" clears a mark: learners never delete. */
export const canDeleteGrammarProgress = adminOnly
